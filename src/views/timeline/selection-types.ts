import type { LanguagePiece, LineLanguage, LineTranslations } from "@braccato/insync/language";
import type { LyricLine } from "@braccato/insync/line";
import type { WordTiming } from "@braccato/insync/word-timing";

// -- Types ---------------------------------------------------------------------

interface ClipboardEntry {
  word: WordTiming;
  lineOffset: number;
  trackType: "word" | "bg";
  piece?: LanguagePiece;
}

interface ClipboardLineLanguages {
  transliteration?: Pick<LineLanguage, "language" | "origin">;
  translations?: LineTranslations;
  wholeLine?: boolean;
}

interface ClipboardData {
  entries: ClipboardEntry[];
  lineLanguages?: Record<number, ClipboardLineLanguages>;
  sourceInstance?: {
    groupId: string;
    instanceIdx: number;
  };
  candidateLines?: LyricLine[];
}

type PasteMode = { status: "idle" } | { status: "preview"; clipboard: ClipboardData };

// -- Exports -------------------------------------------------------------------

export type { ClipboardData, ClipboardEntry, ClipboardLineLanguages, PasteMode };
