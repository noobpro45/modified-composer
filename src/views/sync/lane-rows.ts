import type { Agent } from "@braccato/insync/agent";
import { getAgentColor } from "@braccato/insync/agent-colors";
import { agentDisplayName } from "@braccato/insync/agent-display-name";
import { lineTransliteration } from "@braccato/insync/language-line-languages";
import type { LyricLine } from "@braccato/insync/line";
import { drawnSyllables } from "@braccato/insync/line-drawn-track";
import { backgroundText, lineText } from "@braccato/insync/line-text";
import { mainTrack } from "@braccato/insync/line-track";
import { splitIntoWords, splitIntoWordsWithMeta } from "@braccato/insync/lyric-words";
import { getLanguageDisplayLine, type LanguageDisplayLine } from "@/domain/language/display";
import { getSplitCharacter } from "@/utils/split-character";
import type { LaneGroupTag } from "@/views/sync/shared-sync-tags";

// -- Interfaces ---------------------------------------------------------------

interface LaneSinger {
  name: string;
  color: string;
}

interface WordRun {
  start: number;
  end: number;
}

interface LaneRow {
  line: LyricLine;
  lineIndex: number;
  text: string;
  wordTexts: string[];
  wordRuns: WordRun[];
  backgroundText?: string;
  transliterationText?: string;
  backgroundTransliterationText?: string;
  transliterationWordTexts?: string[];
  showBoth?: boolean;
  singer?: LaneSinger;
  groupTag?: LaneGroupTag;
  folded: boolean;
}

interface LineWords {
  display: LanguageDisplayLine;
  splitCharacter: string;
  showBoth?: boolean;
  wordTexts: string[];
  wordRuns: WordRun[];
}

interface LaneRowsInput {
  lines: readonly LyricLine[];
  displayLines: readonly LanguageDisplayLine[];
  agents: readonly Agent[];
  groupTags: ReadonlyMap<string, LaneGroupTag>;
  folded: ReadonlySet<string>;
  showBoth?: boolean;
}

// -- Cache --------------------------------------------------------------------

// A tap replaces one line object, so every other line keeps its split words and its row.
const wordsByLine = new WeakMap<LyricLine, LineWords>();
const rowByLine = new WeakMap<LyricLine, LaneRow>();

// -- Functions ----------------------------------------------------------------

function laneSinger(agentId: string, agents: readonly Agent[]): LaneSinger {
  const agent = agents.find((candidate) => candidate.id === agentId);
  return { name: agent ? agentDisplayName(agent) : agentId, color: getAgentColor(agentId) };
}

// Syllables split from one word share a run, so the lane spaces words apart and keeps syllables joined.
function wordRunsOf(text: string, slotCount: number): WordRun[] {
  const { trailingSpace } = splitIntoWordsWithMeta(text, getSplitCharacter());
  const runs: WordRun[] = [];
  let start = 0;
  for (let index = 0; index < slotCount; index++) {
    const endsWord = trailingSpace.length !== slotCount || trailingSpace[index] || index === slotCount - 1;
    if (!endsWord) continue;
    runs.push({ start, end: index });
    start = index + 1;
  }
  return runs;
}

function lineWords(line: LyricLine, display: LanguageDisplayLine, showBoth?: boolean): LineWords {
  const splitCharacter = getSplitCharacter();
  const cached = wordsByLine.get(line);
  if (cached?.display === display && cached.splitCharacter === splitCharacter && cached.showBoth === showBoth) {
    return cached;
  }
  const originalSyllables = drawnSyllables(line, "main", splitCharacter);
  const rawLineText = lineText(line, splitCharacter);
  const originalWordTexts = originalSyllables.length
    ? originalSyllables.map((w) => w.text + w.sep)
    : splitIntoWords(rawLineText, splitCharacter);
  const wordTexts = showBoth ? originalWordTexts : (display.wordTexts ?? splitIntoWords(display.text, splitCharacter));
  const words = {
    display,
    splitCharacter,
    showBoth,
    wordTexts,
    wordRuns: wordRunsOf(rawLineText, wordTexts.length),
  };
  wordsByLine.set(line, words);
  return words;
}

function sameSinger(a: LaneSinger | undefined, b: LaneSinger | undefined): boolean {
  return a === b || (a !== undefined && b !== undefined && a.name === b.name && a.color === b.color);
}

function reusedRow(previous: LaneRow | undefined, next: LaneRow): LaneRow {
  const unchanged =
    previous !== undefined &&
    previous.lineIndex === next.lineIndex &&
    previous.wordTexts === next.wordTexts &&
    previous.text === next.text &&
    previous.backgroundText === next.backgroundText &&
    previous.transliterationText === next.transliterationText &&
    previous.backgroundTransliterationText === next.backgroundTransliterationText &&
    previous.transliterationWordTexts === next.transliterationWordTexts &&
    previous.showBoth === next.showBoth &&
    previous.groupTag === next.groupTag &&
    previous.folded === next.folded &&
    sameSinger(previous.singer, next.singer);
  return unchanged ? previous : next;
}

function buildLaneRows({ lines, displayLines, agents, groupTags, folded, showBoth }: LaneRowsInput): LaneRow[] {
  const splitChar = getSplitCharacter();
  const showsSingers = new Set(lines.map((line) => mainTrack(line).agentId)).size > 1;
  let previousAgentId: string | null = null;
  return lines.map((line, lineIndex) => {
    const display = displayLines[lineIndex] ?? getLanguageDisplayLine(line, "original", splitChar);
    const isFolded = folded.has(line.id);
    const agentId = mainTrack(line).agentId;
    const singerChanged = !isFolded && agentId !== previousAgentId;
    if (!isFolded) previousAgentId = agentId;
    const trans = lineTransliteration(line);
    const hasTrans = Boolean(showBoth && trans);
    const { wordTexts, wordRuns } = lineWords(line, display, hasTrans);
    const row = reusedRow(rowByLine.get(line), {
      line,
      lineIndex,
      text: hasTrans ? lineText(line, splitChar) : display.text,
      wordTexts,
      wordRuns,
      backgroundText: hasTrans ? backgroundText(line, splitChar) : display.backgroundText,
      transliterationText: trans?.main.text,
      backgroundTransliterationText: trans?.bg?.text,
      transliterationWordTexts: display.transliterationWordTexts,
      showBoth: hasTrans,
      singer: showsSingers && singerChanged ? laneSinger(agentId, agents) : undefined,
      groupTag: groupTags.get(line.id),
      folded: isFolded,
    });
    rowByLine.set(line, row);
    return row;
  });
}

// -- Exports ------------------------------------------------------------------

export type { LaneRow };
export { buildLaneRows };
