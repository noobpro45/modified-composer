import type { LanguagePiece, LanguagePieces, LineLanguage, LineLanguages } from "@braccato/insync/language";
import { withAlignedTransliteration } from "@braccato/insync/language-align";
import { languageSourceFingerprint } from "@braccato/insync/language-fingerprint";
import { lineTransliteration } from "@braccato/insync/language-line-languages";
import { wholeLineSegments } from "@braccato/insync/language-manual-segments";
import { mappedTransliteration, pieceOf, trackPieces } from "@braccato/insync/language-pieces";
import type { LyricLine, Syllable } from "@braccato/insync/line";
import { backgroundText, lineText } from "@braccato/insync/line-text";
import { drawnSyllables } from "@braccato/insync/line-drawn-track";
import { mainTrack, timedSyllables, trackRole } from "@braccato/insync/line-track";

// -- Helpers ------------------------------------------------------------------

function buildUpdatedPieces(
  syllables: readonly Syllable[],
  existingPieces: LanguagePieces | undefined,
  wordId: string,
  nextTransliteration: string,
): LanguagePieces {
  const next: Record<string, LanguagePiece> = {};
  for (const syllable of syllables) {
    if (syllable.id === wordId) {
      const existing = pieceOf(existingPieces, syllable);
      next[syllable.id] = {
        ...existing,
        text: nextTransliteration,
      };
    } else {
      const existing = pieceOf(existingPieces, syllable);
      next[syllable.id] = existing ?? { text: syllable.text };
    }
  }
  return next;
}

function buildTransliterationLanguage(
  line: LyricLine,
  type: "word" | "bg",
  fullText: string,
  pieces: LanguagePieces | undefined,
  splitChar: string,
  sourceLanguage?: string,
): LineLanguage {
  const existing = lineTransliteration(line);
  const mainText = lineText(line, splitChar);
  const bgText = backgroundText(line, splitChar);
  const language = existing?.language ?? `${sourceLanguage || "und"}-Latn`;
  const sourceFingerprint = languageSourceFingerprint(splitChar, mainText, bgText);

  if (type === "word") {
    return {
      language,
      origin: "manual",
      sourceFingerprint,
      main: {
        text: fullText,
        segments: wholeLineSegments(mainText, fullText),
        ...(pieces ? { pieces } : {}),
        alignmentStatus: "confirmed",
      },
      ...(existing?.bg ? { bg: existing.bg } : {}),
    };
  }

  return {
    language,
    origin: "manual",
    sourceFingerprint,
    main: existing?.main ?? { text: "" },
    bg: {
      text: fullText,
      segments: wholeLineSegments(bgText ?? "", fullText),
      ...(pieces ? { pieces } : {}),
      alignmentStatus: "confirmed",
    },
  };
}

// -- Functions ----------------------------------------------------------------

/**
 * Updates one syllable's (or line-synced line's) transliteration and returns
 * the updated `languages` field for `setLanguageFields`.
 */
function wordTransliterationEdit(
  line: LyricLine,
  syllableId: string,
  type: "word" | "bg",
  nextTransliteration: string,
  splitChar: string,
  sourceLanguage?: string,
): Partial<LyricLine> {
  const trimmed = nextTransliteration.trim();
  if (!trimmed) return {};

  const role = trackRole(type);
  const syllables = drawnSyllables(line, role, splitChar);

  if (type === "word" && timedSyllables(mainTrack(line)).length === 0) {
    const transliteration = buildTransliterationLanguage(line, "word", trimmed, undefined, splitChar, sourceLanguage);
    const languages: LineLanguages = { ...line.languages, transliteration };
    return { languages };
  }

  if (!syllables.some((s) => s.id === syllableId)) return {};

  const aligned = withAlignedTransliteration(line, splitChar);
  const existingPieces = trackPieces(aligned, role === "main" ? "main" : "bg");
  const updatedPieces = buildUpdatedPieces(syllables, existingPieces, syllableId, trimmed);
  const fullText = mappedTransliteration(syllables, updatedPieces) ?? trimmed;
  const transliteration = buildTransliterationLanguage(line, type, fullText, updatedPieces, splitChar, sourceLanguage);
  const languages: LineLanguages = { ...line.languages, transliteration };
  return { languages };
}

// -- Exports ------------------------------------------------------------------

export { wordTransliterationEdit };
