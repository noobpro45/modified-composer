import { lineTransliteration } from "@braccato/insync/language-line-languages";
import { pieceOf, trackPieces } from "@braccato/insync/language-pieces";
import { lineFromFields } from "@braccato/insync/line-from-fields";
import { backgroundTrack, mainTrack, timedSyllables } from "@braccato/insync/line-track";
import { DEFAULT_SPLIT_CHARACTER } from "@braccato/insync/split-character-text";
import { describe, expect, it } from "vitest";
import { wordTransliterationEdit } from "@/domain/language/word-transliteration-edit";
import { createLine, createWord } from "@/test/factories";

describe("wordTransliterationEdit", () => {
  it("updates a word's transliteration and rebuilds the line transliteration text", () => {
    const line = lineFromFields(
      {
        id: "l1",
        agentId: "v1",
        text: "こんにちは 世界",
        words: [createWord({ text: "こんにちは ", begin: 0, end: 1 }), createWord({ text: "世界", begin: 1, end: 2 })],
        languages: {
          transliteration: {
            language: "ja-Latn",
            origin: "google",
            sourceFingerprint: "old",
            main: {
              text: "konnichiwa  sekai",
              segments: [{ original: "こんにちは 世界", transliteration: "konnichiwa  sekai" }],
            },
          },
        },
      },
      DEFAULT_SPLIT_CHARACTER,
    );
    const secondWord = timedSyllables(mainTrack(line))[1];
    const patch = wordTransliterationEdit(line, secondWord.id, "word", "sekai-edited", DEFAULT_SPLIT_CHARACTER, "ja");
    const updated = { ...line, ...patch };
    const trans = lineTransliteration(updated);

    expect(pieceOf(trackPieces(updated, "main"), secondWord)?.text).toBe("sekai-edited");
    expect(trans?.main.text).toBe("konnichiwa  sekai-edited");
    expect(trans?.origin).toBe("manual");
    expect(trans?.main.alignmentStatus).toBe("confirmed");
  });

  it("updates a line-synced line without creating timed syllables", () => {
    const line = createLine({ id: "l2", text: "東京", begin: 0, end: 2 });

    const patch = wordTransliterationEdit(line, "missing", "word", "Tokyo", DEFAULT_SPLIT_CHARACTER, "ja");
    const updated = { ...line, ...patch };
    const trans = lineTransliteration(updated);

    expect(timedSyllables(mainTrack(updated))).toEqual([]);
    expect(trans?.main.text).toBe("Tokyo");
    expect(trans?.language).toBe("ja-Latn");
  });

  it("updates a background word's transliteration", () => {
    const line = lineFromFields(
      {
        id: "l3",
        agentId: "v1",
        text: "Main",
        backgroundText: "おお 声",
        words: [createWord({ text: "Main", begin: 0, end: 1 })],
        backgroundWords: [
          createWord({ text: "おお ", begin: 1, end: 2 }),
          createWord({ text: "声", begin: 2, end: 3 }),
        ],
        languages: {
          transliteration: {
            language: "ja-Latn",
            origin: "manual",
            sourceFingerprint: "fp",
            main: {
              text: "Main",
              segments: [{ original: "Main", transliteration: "Main" }],
            },
            bg: {
              text: "oo  koe",
            },
          },
        },
      },
      DEFAULT_SPLIT_CHARACTER,
    );
    const firstBg = timedSyllables(backgroundTrack(line)!)[0];
    const patch = wordTransliterationEdit(line, firstBg.id, "bg", "oh", DEFAULT_SPLIT_CHARACTER, "ja");
    const updated = { ...line, ...patch };
    const trans = lineTransliteration(updated);

    expect(pieceOf(trackPieces(updated, "bg"), firstBg)?.text).toBe("oh");
    expect(trans?.bg?.text).toBe("oh  koe");
    expect(trans?.main.text).toBe("Main");
  });
});
