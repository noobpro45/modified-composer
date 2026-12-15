import type { TransliterationSegment } from "@braccato/insync/language";
import { wholeLineSegments } from "@braccato/insync/language-manual-segments";
import { containsNonLatin } from "@braccato/insync/language-script-detection";
import { type AiClientConfig, type RawAiLine, requestAiJson } from "@/services/ai-language-client";
import type {
  LanguageLineInput,
  LanguageProvider,
  TranslationBatchResult,
  TranslationLineResult,
  TransliterationBatchResult,
  TransliterationLineResult,
} from "@/services/language-provider";
import { useSettingsStore } from "@/stores/settings";

// -- Constants ----------------------------------------------------------------

const CHUNK_SIZE = 40;

// -- Helpers ------------------------------------------------------------------

function currentAiConfig(): AiClientConfig {
  const { aiProviderPreset, aiApiKey, aiBaseUrl, aiModel } = useSettingsStore.getState();
  return { preset: aiProviderPreset, apiKey: aiApiKey, baseUrl: aiBaseUrl, model: aiModel };
}

function normalizeSegments(originalLine: string, rawSegments: unknown, fallbackText: string): TransliterationSegment[] {
  if (!Array.isArray(rawSegments) || rawSegments.length === 0) {
    return fallbackText ? wholeLineSegments(originalLine, fallbackText) : [];
  }
  const parsed: TransliterationSegment[] = [];
  let reconstructed = "";
  for (const item of rawSegments) {
    if (!item || typeof item !== "object") return wholeLineSegments(originalLine, fallbackText);
    const { original, transliteration } = item as { original?: unknown; transliteration?: unknown };
    if (typeof original !== "string" || typeof transliteration !== "string") {
      return wholeLineSegments(originalLine, fallbackText);
    }
    reconstructed += original;
    parsed.push({ original, transliteration });
  }
  if (reconstructed !== originalLine) {
    return fallbackText ? wholeLineSegments(originalLine, fallbackText) : [];
  }
  return parsed;
}

function chunkLines(lines: readonly LanguageLineInput[]): LanguageLineInput[][] {
  const chunks: LanguageLineInput[][] = [];
  for (let i = 0; i < lines.length; i += CHUNK_SIZE) {
    chunks.push(lines.slice(i, i + CHUNK_SIZE));
  }
  return chunks;
}

// -- Provider -----------------------------------------------------------------

function createAiLanguageProvider(getConfig: () => AiClientConfig = currentAiConfig): LanguageProvider {
  return {
    id: "ai",

    async translate(
      lines: LanguageLineInput[],
      targetLanguage: string,
      sourceLanguage = "auto",
      signal?: AbortSignal,
    ): Promise<TranslationBatchResult> {
      if (lines.length === 0) return { detectedLanguage: "", lines: [] };
      const config = getConfig();
      const systemPrompt = [
        "You translate song lyrics with one natural, singing-friendly translation per line while preserving line IDs.",
        "You MUST return an entry for EVERY input line id; do not skip any line.",
        'Respond ONLY with JSON: {"detectedLanguage":"<bcp47>","lines":[{"id":"...","text":"..."}]}.',
      ].join(" ");
      const resultsById = new Map<string, TranslationLineResult>();
      let detectedLanguage = "";

      const runChunk = async (chunk: LanguageLineInput[]) => {
        const userPrompt = JSON.stringify({ task: "translate", sourceLanguage, targetLanguage, lines: chunk });
        const parsed = await requestAiJson(config, systemPrompt, userPrompt, signal);
        if (!detectedLanguage && typeof parsed.detectedLanguage === "string") {
          detectedLanguage = parsed.detectedLanguage;
        }
        const byId = new Map<string, string>();
        if (Array.isArray(parsed.lines)) {
          for (const entry of parsed.lines as RawAiLine[]) {
            if (typeof entry?.id === "string" && typeof entry?.text === "string") {
              byId.set(entry.id, entry.text.trim());
            }
          }
        }
        const missing: LanguageLineInput[] = [];
        for (const input of chunk) {
          const text = byId.get(input.id) ?? null;
          if (text === null) {
            missing.push(input);
          } else {
            resultsById.set(input.id, { id: input.id, text, failed: false });
          }
        }
        return missing;
      };

      try {
        for (const chunk of chunkLines(lines)) {
          const missing = await runChunk(chunk);
          if (missing.length > 0 && missing.length < chunk.length) {
            await runChunk(missing);
          }
        }
        return {
          detectedLanguage,
          lines: lines.map((input) => resultsById.get(input.id) ?? { id: input.id, text: null, failed: true }),
        };
      } catch (error) {
        if ((error as Error).name === "AbortError") throw error;
        const message = error instanceof Error ? error.message : String(error);
        return {
          detectedLanguage,
          lines: lines.map((line) => ({ id: line.id, text: null, failed: true })),
          error: message,
        };
      }
    },

    async transliterate(
      lines: LanguageLineInput[],
      sourceLanguage = "auto",
      signal?: AbortSignal,
    ): Promise<TransliterationBatchResult> {
      const nonLatinLines = lines.filter((line) => containsNonLatin(line.text));
      if (nonLatinLines.length === 0) {
        return {
          detectedLanguage: "",
          language: sourceLanguage === "auto" ? "und-Latn" : `${sourceLanguage}-Latn`,
          lines: lines.map((line) => ({ id: line.id, text: null, segments: [] })),
        };
      }

      const config = getConfig();
      const systemPrompt = [
        "You romanize/transliterate non-Latin song lyrics into Latin script as sung (e.g. Japanese romaji with accurate kanji reading in context, particles wa/o/e as sung, small っ doubling the next consonant; Korean Revised Romanization; Chinese pinyin without tone marks).",
        "Formatting: use TWO spaces between words of the original and ONE space inside a word (e.g. 'Mizu tamari ni  ashi o  tsukkonde').",
        "CRITICAL: Every `romanization` and `segment.transliteration` MUST use Latin letters only. NEVER copy or echo the original non-Latin script. You MUST return an entry for EVERY input line id.",
        'Example: input {"id":"1","text":"水溜りに 足を 突っ込んで"} -> {"id":"1","romanization":"Mizu tamari ni  ashi o  tsukkonde","segments":[{"original":"水溜りに","transliteration":"Mizu tamari ni"},{"original":" ","transliteration":"  "},{"original":"足を","transliteration":"ashi o"},{"original":" ","transliteration":"  "},{"original":"突っ込んで","transliteration":"tsukkonde"}]}.',
        'Respond ONLY with JSON: {"detectedLanguage":"<bcp47>","lines":[{"id":"...","romanization":"<latin romanization>","segments":[{"original":"<exact substring>","transliteration":"<latin>"}]}]}.',
        "Concatenating every segment.original in a line MUST equal the exact input line text.",
      ].join(" ");

      const resultsById = new Map<string, TransliterationLineResult>();
      let detectedLanguage = "";

      const runChunk = async (chunk: LanguageLineInput[]) => {
        const userPrompt = JSON.stringify({ task: "transliterate", sourceLanguage, lines: chunk });
        const parsed = await requestAiJson(config, systemPrompt, userPrompt, signal);
        if (!detectedLanguage && typeof parsed.detectedLanguage === "string") {
          detectedLanguage = parsed.detectedLanguage;
        }
        const rawById = new Map<string, RawAiLine>();
        if (Array.isArray(parsed.lines)) {
          for (const entry of parsed.lines as RawAiLine[]) {
            if (typeof entry?.id === "string") rawById.set(entry.id, entry);
          }
        }
        const missing: LanguageLineInput[] = [];
        for (const input of chunk) {
          const raw = rawById.get(input.id);
          const candidate =
            typeof raw?.romanization === "string"
              ? raw.romanization.trim()
              : typeof raw?.text === "string"
                ? raw.text.trim()
                : "";
          const text = candidate && !containsNonLatin(candidate) ? candidate : null;
          if (!text) {
            missing.push(input);
            resultsById.set(input.id, { id: input.id, text: null, segments: [], failed: true });
          } else {
            resultsById.set(input.id, {
              id: input.id,
              text,
              segments: normalizeSegments(input.text, raw?.segments, text),
            });
          }
        }
        return missing;
      };

      try {
        for (const chunk of chunkLines(nonLatinLines)) {
          const missing = await runChunk(chunk);
          if (missing.length > 0 && missing.length < chunk.length) {
            await runChunk(missing);
          }
        }
        const resolvedSource = sourceLanguage !== "auto" ? sourceLanguage : detectedLanguage || "und";
        return {
          detectedLanguage,
          language: `${resolvedSource}-Latn`,
          lines: lines.map((line) => resultsById.get(line.id) ?? { id: line.id, text: null, segments: [] }),
        };
      } catch (error) {
        if ((error as Error).name === "AbortError") throw error;
        const message = error instanceof Error ? error.message : String(error);
        const resolvedSource = sourceLanguage !== "auto" ? sourceLanguage : detectedLanguage || "und";
        return {
          detectedLanguage,
          language: `${resolvedSource}-Latn`,
          lines: lines.map((line) =>
            containsNonLatin(line.text)
              ? { id: line.id, text: null, segments: [], failed: true }
              : { id: line.id, text: null, segments: [] },
          ),
          error: message,
        };
      }
    },
  };
}

const aiLanguageProvider = createAiLanguageProvider();

// -- Exports ------------------------------------------------------------------

export { aiLanguageProvider, createAiLanguageProvider };
export type { AiClientConfig };
