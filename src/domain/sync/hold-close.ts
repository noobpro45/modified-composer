import type { LineUpdate, LyricLine } from "@/domain/line/model";
import type { SyncCursor } from "@/domain/sync/cursor";
import { closeSlotWords } from "@/domain/sync/slot-close";
import { enforceOrderAround } from "@/domain/word/order";

// -- Types --------------------------------------------------------------------

interface ClosedHold {
  update: LineUpdate;
  clampedTo: number | null;
  closeEnd: number;
}

// -- Helpers ------------------------------------------------------------------

function closeHeldWord(lines: readonly LyricLine[], cursor: SyncCursor, time: number): ClosedHold | null {
  const line = lines[cursor.lineIndex];
  if (!line) return null;
  const held = line.words?.[cursor.wordIndex];
  if (!held || held.begin !== held.end) return null;

  const words = enforceOrderAround(closeSlotWords(line.words ?? [], cursor.wordIndex, time), cursor.wordIndex);
  return {
    update: { id: line.id, updates: { words } },
    clampedTo: time < held.begin ? held.begin : null,
    closeEnd: Math.max(time, held.begin),
  };
}

function closeHeldLine(lines: readonly LyricLine[], cursor: SyncCursor, time: number): ClosedHold | null {
  const line = lines[cursor.lineIndex];
  if (!line) return null;
  if (line.words?.length) {
    const lastIndex = line.words.length - 1;
    const last = line.words[lastIndex];
    const words = enforceOrderAround(closeSlotWords(line.words, lastIndex, time), lastIndex);
    return {
      update: { id: line.id, updates: { words } },
      clampedTo: time < last.begin ? last.begin : null,
      closeEnd: Math.max(time, last.begin),
    };
  }
  if (line.begin === undefined || line.end !== line.begin) return null;
  const end = Math.max(time, line.begin);
  return {
    update: { id: line.id, updates: { end } },
    clampedTo: time < line.begin ? line.begin : null,
    closeEnd: end,
  };
}

// -- Exports ------------------------------------------------------------------

export { closeHeldLine, closeHeldWord };
