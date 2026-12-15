import type { LyricLine } from "@braccato/insync/line";
import type { LanguageProviderMode } from "@/domain/language/ai-providers";
import { aiLanguageProvider } from "@/services/ai-language-provider";
import { googleLanguageProvider } from "@/services/google-language-provider";
import { useSettingsStore } from "@/stores/settings";
import type { TranslationGeneration, TransliterationGeneration } from "@/views/languages/generated-language-updates";
import { languageGenerationInputs } from "@/views/languages/generation-inputs";

// -- Interfaces ---------------------------------------------------------------

interface LanguageGenerationRequest {
  translations: readonly string[];
  transliteration: boolean;
  sourceLanguage: string;
  signal: AbortSignal;
  romanizationCase?: "preserve" | "lowercase";
  providerMode?: LanguageProviderMode;
}

interface LanguageGenerationResult {
  transliteration?: TransliterationGeneration;
  translations: TranslationGeneration[];
  failedLineIds: ReadonlySet<string>;
  error?: string;
  detectedLanguage?: string;
}

// -- Functions ----------------------------------------------------------------

async function requestLanguageGeneration(
  lines: readonly LyricLine[],
  { translations, transliteration, sourceLanguage, signal, romanizationCase, providerMode }: LanguageGenerationRequest,
): Promise<LanguageGenerationResult> {
  const mode = providerMode ?? useSettingsStore.getState().languageProvider;
  const provider = mode === "ai" ? aiLanguageProvider : googleLanguageProvider;
  const { mainInputs, bgInputs } = languageGenerationInputs(lines);
  const [romanizationResults, translationResults] = await Promise.all([
    transliteration
      ? Promise.all([
          provider.transliterate(mainInputs, sourceLanguage, signal),
          provider.transliterate(bgInputs, sourceLanguage, signal),
        ])
      : Promise.resolve(null),
    Promise.all(
      translations.flatMap((language) => [
        provider.translate(mainInputs, language, sourceLanguage, signal),
        provider.translate(bgInputs, language, sourceLanguage, signal),
      ]),
    ),
  ]);
  const [romanMain, romanBg] = romanizationResults ?? [];
  const formatRoman = <
    T extends { text: string | null; segments: Array<{ original: string; transliteration: string }> },
  >(
    result: T,
  ): T =>
    romanizationCase === "lowercase"
      ? {
          ...result,
          text: result.text ? result.text.toLowerCase() : null,
          segments: result.segments.map((seg) => ({
            original: seg.original,
            transliteration: seg.transliteration.toLowerCase(),
          })),
        }
      : result;

  return {
    transliteration: romanMain
      ? {
          language: romanMain.language,
          backgroundLanguage: romanBg?.language,
          main: new Map(romanMain.lines.map((result) => [result.id, formatRoman(result)])),
          background: new Map(romanBg?.lines.map((result) => [result.id, formatRoman(result)]) ?? []),
        }
      : undefined,
    translations: translations.map((language, index) => ({
      language,
      main: new Map(translationResults[index * 2].lines.map((result) => [result.id, result])),
      background: new Map(translationResults[index * 2 + 1].lines.map((result) => [result.id, result])),
    })),
    failedLineIds: new Set(
      [...(romanizationResults ?? []), ...translationResults].flatMap((batch) =>
        batch.lines.flatMap((result) => (result.failed ? [result.id] : [])),
      ),
    ),
    error: [...(romanizationResults ?? []), ...translationResults].find((batch) => batch.error)?.error,
    detectedLanguage: romanMain?.detectedLanguage || translationResults[0]?.detectedLanguage,
  };
}

// -- Exports ------------------------------------------------------------------

export type { LanguageGenerationResult };
export { requestLanguageGeneration };
