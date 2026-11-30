import { withSeededBackground } from "@/domain/line/background";
import { type TimeRange, timeRangeResolver } from "@/domain/group/shared-timing";
import type { LinkGroup } from "@/domain/group/template";
import { applyLineUpdates } from "@/domain/line/apply-line-updates";
import { mainBounds } from "@/domain/line/bounds";
import { type LineUpdate, type LooseLine, type LyricLine, reconcileLine } from "@/domain/line/model";
import { clampShiftDelta, shiftLineTiming, shiftWords } from "@/domain/line/shift";
import { isSyncableLine } from "@/domain/line/sync-progress";
import { type SyncCursor, type SyncSlot, advanceCursor, previousSlot, slotBounds } from "@/domain/sync/cursor";
import { closeHeldLine, closeHeldWord } from "@/domain/sync/hold-close";
import { type SkippedInstance, skippedSharedInstances } from "@/domain/sync/skipped-instances";
import { closeSlotWords, closingUpdate, previousSlotEnd, tapEnd } from "@/domain/sync/slot-close";
import { enforceOrderAround } from "@/domain/word/order";
import type { WordTiming } from "@/domain/word/timing";
import { createInitialBgWords, splitIntoWordsWithMeta } from "@/utils/sync-helpers";

// -- Types --------------------------------------------------------------------

type SyncGesture =
  | "tap-word"
  | "tap-line"
  | "hold-start"
  | "hold-end"
  | "hold-tap"
  | "hold-line-start"
  | "hold-line-end"
  | "hold-line-tap";

interface GestureContext {
  cursor: SyncCursor;
  jumped: boolean;
  time: number;
  defaultWordDuration: number;
  groups?: readonly LinkGroup[];
  skippedInstances?: readonly SkippedInstance[];
}

interface GestureCommit {
  lineUpdates: LineUpdate[];
  nextCursor: SyncCursor;
  nextJumped: boolean;
  clampedTo: number | null;
}

interface SlotWrite {
  update: LineUpdate;
  clampedTo: number | null;
  closes: LineUpdate | null;
}

// -- Floor ----------------------------------------------------------------

interface Anchor {
  slot: SyncSlot | null;
  floor: number;
}

function closableSlot(lines: readonly LyricLine[], slot: SyncSlot): SyncSlot {
  const words = lines[slot.lineIndex]?.words;
  return slot.wordIndex === null && words?.length ? { lineIndex: slot.lineIndex, wordIndex: words.length - 1 } : slot;
}

// A re-record may start inside the previous slot; one that lands before that slot begins is early and snaps to its end.
function anchorBefore(lines: readonly LyricLine[], ctx: GestureContext, granularity: "line" | "word"): Anchor {
  const previous = previousSlot(lines, ctx.cursor, granularity);
  if (!previous) return { slot: null, floor: 0 };
  const slot = closableSlot(lines, previous);
  const bounds = slotBounds(lines, slot);
  if (!bounds) return { slot: null, floor: 0 };
  return { slot, floor: ctx.jumped && ctx.time <= bounds.begin ? bounds.end : bounds.begin };
}

// A placed shared instance keeps the shared end of its last word, even when an undo lost the jump past it.
function followsSkippedInstance(
  lines: readonly LyricLine[],
  ctx: GestureContext,
  granularity: "line" | "word",
): boolean {
  const previous = previousSlot(lines, ctx.cursor, granularity);
  if (!previous || !ctx.groups?.some((group) => group.sharesTiming)) return false;
  const previousId = lines[previous.lineIndex].id;
  const skippedInstances = ctx.skippedInstances ?? skippedSharedInstances(lines, ctx.groups);
  return skippedInstances.some((skipped) => skipped.lineIds.includes(previousId));
}

function withJumpPastSkipped(lines: readonly LyricLine[], ctx: GestureContext, granularity: "line" | "word") {
  return ctx.jumped || !followsSkippedInstance(lines, ctx, granularity) ? ctx : { ...ctx, jumped: true };
}

function rangeOfLine(lines: readonly LyricLine[], line: LyricLine, ctx: GestureContext): TimeRange {
  return timeRangeResolver(lines, ctx.groups ?? [], Number.POSITIVE_INFINITY)(line);
}

// -- Background -----------------------------------------------------------------

function backgroundFor(line: LyricLine, begin: number): { backgroundWords?: WordTiming[] } {
  const oldMain = mainBounds(line);
  if (line.backgroundWords?.length) {
    return oldMain ? { backgroundWords: shiftWords(line.backgroundWords, begin - oldMain.begin) } : {};
  }
  if (line.backgroundText) return { backgroundWords: createInitialBgWords(line.backgroundText, begin) };
  return {};
}

function withSeededBackgroundUpdate(line: LyricLine, updates: Partial<LyricLine>): Partial<LyricLine> {
  const backgroundWords = withSeededBackground(reconcileLine({ ...line, ...updates })).backgroundWords;
  return backgroundWords === line.backgroundWords ? updates : { ...updates, backgroundWords };
}

// -- Word slot writing ----------------------------------------------------------

function slotText(line: LyricLine, wordIndex: number): string | null {
  const { parts, trailingSpace } = splitIntoWordsWithMeta(line.text);
  const text = parts[wordIndex];
  if (!text) return null;
  return trailingSpace[wordIndex] ? `${text} ` : text;
}

function writeWord(lines: readonly LyricLine[], gestureCtx: GestureContext, open: boolean): SlotWrite | null {
  const ctx = withJumpPastSkipped(lines, gestureCtx, "word");
  const { cursor } = ctx;
  const line = lines[cursor.lineIndex];
  if (!isSyncableLine(line)) return null;
  const text = slotText(line, cursor.wordIndex);
  const existing = line.words ?? [];
  if (text === null || cursor.wordIndex > existing.length) return null;

  const anchor = anchorBefore(lines, ctx, "word");
  const { slot } = anchor;
  const crossLine = slot && slot.lineIndex !== cursor.lineIndex ? slot : null;
  const floor = Math.max(crossLine ? 0 : anchor.floor, rangeOfLine(lines, line, ctx).min);
  const begin = Math.max(ctx.time, floor);
  const nextWord = existing[cursor.wordIndex + 1];
  const provisional = open ? begin : tapEnd(begin, ctx.defaultWordDuration);
  const end = nextWord && nextWord.begin >= begin ? Math.min(provisional, nextWord.begin) : provisional;

  let words = [...existing];
  words[cursor.wordIndex] = { ...existing[cursor.wordIndex], text, begin, end };

  const previousEnd = previousSlotEnd(lines, slot, {
    lineIndex: cursor.lineIndex,
    keepsSetEnds: true,
    replacedBegin: cursor.wordIndex === 0 ? mainBounds(line)?.begin : existing[cursor.wordIndex]?.begin,
    begin,
    open,
    jumped: ctx.jumped,
    defaultWordDuration: ctx.defaultWordDuration,
  });
  const sameLine = slot && slot.lineIndex === cursor.lineIndex ? slot : null;
  if (sameLine && sameLine.wordIndex !== null && previousEnd !== null) {
    words = closeSlotWords(words, sameLine.wordIndex, previousEnd);
  }
  words = enforceOrderAround(words, cursor.wordIndex);

  const background = cursor.wordIndex === 0 ? backgroundFor(line, begin) : {};

  return {
    update: { id: line.id, updates: { words, ...background } },
    clampedTo: ctx.time < floor ? floor : null,
    closes: closingUpdate(lines, crossLine, previousEnd),
  };
}

// -- Line slot writing ------------------------------------------------------------

function writeLine(lines: readonly LyricLine[], gestureCtx: GestureContext, open = false): SlotWrite | null {
  const ctx = withJumpPastSkipped(lines, gestureCtx, "line");
  const { cursor } = ctx;
  const line = lines[cursor.lineIndex];
  if (!isSyncableLine(line)) return null;

  const anchor = anchorBefore(lines, ctx, "line");
  const { slot } = anchor;
  const range = rangeOfLine(lines, line, ctx);
  const floor = Math.max(anchor.floor, range.min);
  const oldMain = mainBounds(line);
  const delta = oldMain ? clampShiftDelta([line], Math.max(ctx.time, floor) - oldMain.begin, range) : 0;
  const begin = oldMain ? oldMain.begin + delta : Math.max(ctx.time, floor);
  const updates: Partial<LyricLine> =
    oldMain && (!open || line.words?.length)
      ? withSeededBackgroundUpdate(line, shiftLineTiming(line, delta))
      : { begin, end: begin, ...backgroundFor(line, begin) };

  return {
    update: { id: line.id, updates },
    clampedTo: ctx.time < floor ? floor : null,
    closes: closingUpdate(
      lines,
      slot,
      // A Line mode tap shifts the whole line, end included, so an end this pass moved reads as set.
      previousSlotEnd(lines, slot, {
        lineIndex: cursor.lineIndex,
        keepsSetEnds: false,
        replacedBegin: oldMain?.begin,
        begin,
        open,
        jumped: ctx.jumped,
        defaultWordDuration: ctx.defaultWordDuration,
      }),
    ),
  };
}

// -- Merge and apply ---------------------------------------------------------------

// Narrows like reconcileLine for timed words, so one merged update lands the same as the two applied in order.
function mergeLineUpdate(first: Partial<LyricLine>, second: Partial<LyricLine>): Partial<LyricLine> {
  const merged: Partial<LooseLine> = { ...first, ...second };
  const { words, begin, end, ...rest } = merged;
  if (words !== undefined) return { ...rest, words };
  return {
    ...rest,
    ...("words" in merged ? { words } : {}),
    ...("begin" in merged ? { begin } : {}),
    ...("end" in merged ? { end } : {}),
  };
}

function mergeUpdates(a: readonly LineUpdate[], b: readonly LineUpdate[]): LineUpdate[] {
  const merged = new Map(a.map((u) => [u.id, u.updates]));
  for (const u of b) {
    const earlier = merged.get(u.id);
    merged.set(u.id, earlier ? mergeLineUpdate(earlier, u.updates) : u.updates);
  }
  return [...merged].map(([id, updates]) => ({ id, updates }));
}

function slotWriteToUpdates(write: SlotWrite): LineUpdate[] {
  return write.closes ? [write.update, write.closes] : [write.update];
}

// -- Dispatcher -------------------------------------------------------------------

function commitGesture(lines: readonly LyricLine[], gesture: SyncGesture, ctx: GestureContext): GestureCommit | null {
  const isLine =
    gesture === "tap-line" ||
    gesture === "hold-line-start" ||
    gesture === "hold-line-end" ||
    gesture === "hold-line-tap";
  const granularity = isLine ? "line" : "word";
  const writeSlot = isLine ? writeLine : writeWord;

  if (gesture === "tap-word" || gesture === "hold-start" || gesture === "tap-line" || gesture === "hold-line-start") {
    const open = gesture === "hold-start" || gesture === "hold-line-start";
    const write = writeSlot(lines, ctx, open);
    if (!write) return null;
    return {
      lineUpdates: slotWriteToUpdates(write),
      nextCursor: open ? ctx.cursor : advanceCursor(lines, ctx.cursor, granularity),
      nextJumped: open ? ctx.jumped : false,
      clampedTo: write.clampedTo,
    };
  }

  const closed = (isLine ? closeHeldLine : closeHeldWord)(lines, ctx.cursor, ctx.time);
  if (!closed) return null;
  const nextCursor = advanceCursor(lines, ctx.cursor, granularity);

  if (gesture === "hold-end" || gesture === "hold-line-end") {
    return { lineUpdates: [closed.update], nextCursor, nextJumped: false, clampedTo: closed.clampedTo };
  }

  const linesAfterClose = applyLineUpdates(lines, [closed.update]);
  const opened = writeSlot(linesAfterClose, { ...ctx, cursor: nextCursor, jumped: true, time: closed.closeEnd }, true);
  const lineUpdates = opened ? mergeUpdates([closed.update], [opened.update]) : [closed.update];
  return { lineUpdates, nextCursor, nextJumped: false, clampedTo: closed.clampedTo };
}

// -- Exports ------------------------------------------------------------------

export type { GestureCommit, GestureContext, SyncGesture };
export { commitGesture };
