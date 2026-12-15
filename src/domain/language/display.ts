import {
  getLanguageDisplayLine as insyncGetLanguageDisplayLine,
  type LanguageDisplayLine as InsyncLanguageDisplayLine,
} from "@braccato/insync/language-display";
import type { LyricLine } from "@braccato/insync/line";

// -- Types --------------------------------------------------------------------

type LanguageTextVariant = "original" | "transliteration" | "both";

interface LanguageDisplayLine extends InsyncLanguageDisplayLine {
  transliterationWordTexts?: string[];
  backgroundTransliterationWordTexts?: string[];
}

// -- Helpers ------------------------------------------------------------------

function isLanguageTextVariant(value: unknown): value is LanguageTextVariant {
  return value === "original" || value === "transliteration" || value === "both";
}

function getLanguageDisplayLine(line: LyricLine, variant: LanguageTextVariant, splitChar: string): LanguageDisplayLine {
  if (variant !== "both") {
    return insyncGetLanguageDisplayLine(line, variant, splitChar);
  }
  const orig = insyncGetLanguageDisplayLine(line, "original", splitChar);
  const trans = insyncGetLanguageDisplayLine(line, "transliteration", splitChar);
  const hasTrans = trans.text && trans.text !== orig.text;
  const hasBgTrans = orig.backgroundText && trans.backgroundText && trans.backgroundText !== orig.backgroundText;

  return {
    ...orig,
    text: hasTrans ? `${orig.text} (${trans.text})` : orig.text,
    backgroundText: hasBgTrans ? `${orig.backgroundText} (${trans.backgroundText})` : orig.backgroundText,
    transliterationWordTexts: hasTrans ? trans.wordTexts : undefined,
    backgroundTransliterationWordTexts: hasBgTrans ? trans.backgroundWordTexts : undefined,
  };
}

// -- Exports ------------------------------------------------------------------

export type { LanguageDisplayLine, LanguageTextVariant };
export { getLanguageDisplayLine, isLanguageTextVariant };
