import type {
  BackgroundLanguage,
  LanguagePieces,
  LanguageSide,
  LineLanguage,
  LineLanguages,
  LineTranslations,
  TrackLanguage,
} from "@braccato/insync/language";
import { languageSourceFingerprint } from "@braccato/insync/language-fingerprint";
import { wholeLineSegments } from "@braccato/insync/language-manual-segments";
import { mappedTransliteration, pieceOf, withAddedPieces } from "@braccato/insync/language-pieces";
import type { LyricLine } from "@braccato/insync/line";
import { drawnSyllables } from "@braccato/insync/line-drawn-track";
import { backgroundText, lineText } from "@braccato/insync/line-text";
import type { ClipboardLineLanguages } from "@/views/timeline/selection-types";

// -- Helpers ------------------------------------------------------------------

function deriveTrackText(line: LyricLine, side: LanguageSide, pieces: LanguagePieces | undefined, splitChar: string) {
  const syllables = drawnSyllables(line, side, splitChar);
  const full = mappedTransliteration(syllables, pieces);
  if (full !== null) return { text: full, complete: true };
  const withPieces = syllables.filter((s) => pieceOf(pieces, s)?.text !== undefined);
  return { text: mappedTransliteration(withPieces, pieces) ?? "", complete: false };
}

function updatedTrackLanguage(
  line: LyricLine,
  side: LanguageSide,
  existing: TrackLanguage | BackgroundLanguage | undefined,
  pieces: LanguagePieces | undefined,
  splitChar: string,
): TrackLanguage {
  const derived = deriveTrackText(line, side, pieces, splitChar);
  const text = derived.text || existing?.text || "";
  const original = (side === "main" ? lineText(line, splitChar) : backgroundText(line, splitChar)) ?? "";
  return {
    ...existing,
    text,
    segments: wholeLineSegments(original, text),
    ...(pieces ? { pieces } : {}),
    alignmentStatus: derived.complete ? "confirmed" : (existing?.alignmentStatus ?? "confirmed"),
  };
}

function ensureTransliterationShell(
  languages: LineLanguages | undefined,
  source: ClipboardLineLanguages | undefined,
  hasBg: boolean,
): LineLanguage {
  const existing = languages?.transliteration;
  if (existing) {
    return hasBg && !existing.bg ? { ...existing, bg: { text: "" } } : existing;
  }
  return {
    language: source?.transliteration?.language ?? "und-Latn",
    origin: source?.transliteration?.origin ?? "manual",
    sourceFingerprint: "",
    main: { text: "" },
    ...(hasBg ? { bg: { text: "" } } : {}),
  };
}

// -- Public -------------------------------------------------------------------

function pasteLanguages(
  line: LyricLine,
  mainPieces: LanguagePieces,
  bgPieces: LanguagePieces,
  source: ClipboardLineLanguages | undefined,
  splitChar: string,
): LineLanguages | undefined {
  const hasMain = Object.keys(mainPieces).length > 0;
  const hasBg = Object.keys(bgPieces).length > 0;
  const hasTranslations = !!source?.translations && Object.keys(source.translations).length > 0;
  if (!hasMain && !hasBg && !hasTranslations) return line.languages;

  const mainText = lineText(line, splitChar);
  const bgText = backgroundText(line, splitChar);
  const fingerprint = languageSourceFingerprint(splitChar, mainText, bgText);
  let languages: LineLanguages | undefined = line.languages;

  if (hasMain || hasBg) {
    const shell = ensureTransliterationShell(languages, source, hasBg);
    let next: LineLanguages = { ...languages, transliteration: shell };
    if (hasMain) next = withAddedPieces(next, "main", mainPieces) ?? next;
    if (hasBg) next = withAddedPieces(next, "bg", bgPieces) ?? next;
    const translit = next.transliteration;
    if (translit) {
      languages = {
        ...next,
        transliteration: {
          ...translit,
          sourceFingerprint: fingerprint,
          main: hasMain
            ? updatedTrackLanguage(line, "main", translit.main, translit.main.pieces, splitChar)
            : translit.main,
          ...(translit.bg && {
            bg: hasBg ? updatedTrackLanguage(line, "bg", translit.bg, translit.bg.pieces, splitChar) : translit.bg,
          }),
        },
      };
    }
  }

  if (hasTranslations && source?.translations) {
    const existing = languages?.translations ?? {};
    const merged: LineTranslations = { ...existing };
    for (const [lang, entry] of Object.entries(source.translations)) {
      if (!(lang in existing) || source.wholeLine) {
        merged[lang] = { ...entry, sourceFingerprint: fingerprint };
      }
    }
    languages = { ...languages, translations: merged };
  }

  return languages;
}

export { pasteLanguages };
