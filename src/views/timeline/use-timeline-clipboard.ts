import { lineTransliteration } from "@braccato/insync/language-line-languages";
import { languageSide, pieceOf } from "@braccato/insync/language-pieces";
import type { LyricLine } from "@braccato/insync/line";
import { drawnPieces, drawnSyllables } from "@braccato/insync/line-drawn-track";
import { trackRole } from "@braccato/insync/line-track";
import { pluralize } from "@braccato/insync/pluralize";
import { resolveAddresses } from "@braccato/insync/selection-resolve";
import { copiedSyllable } from "@braccato/insync/word-syllable-groups";
import { useCallback } from "react";
import { toast } from "sonner";
import { getSplitCharacter } from "@/utils/split-character";
import { buildCandidateLines } from "@/views/timeline/build-candidate-lines";
import { deleteSelectedWords } from "@/views/timeline/delete-selected-words";
import { selectedBannerInstance } from "@/views/timeline/selected-banner";
import type { ClipboardData, ClipboardEntry, ClipboardLineLanguages } from "@/views/timeline/selection-types";
import { useTimelineStore } from "@/views/timeline/timeline-store";

// -- Hook ---------------------------------------------------------------------

function useTimelineClipboard(lines: readonly LyricLine[]) {
  const handleCopy = useCallback(() => {
    const { selectedWords } = useTimelineStore.getState();
    const resolved = resolveAddresses(lines, selectedWords, getSplitCharacter());
    if (resolved.length === 0) return;

    const splitChar = getSplitCharacter();
    const minLineIndex = Math.min(...resolved.map((w) => w.lineIndex));
    const entries: ClipboardEntry[] = [];
    const lineLanguages: Record<number, ClipboardLineLanguages> = {};

    const copiedByTrack = new Map<string, Set<number>>();
    for (const w of resolved) {
      const key = `${w.lineIndex}:${w.type}`;
      copiedByTrack.set(key, (copiedByTrack.get(key) ?? new Set()).add(w.wordIndex));
    }
    for (const sel of resolved) {
      const line = lines[sel.lineIndex];
      if (!line) continue;
      const wordsArray = drawnSyllables(line, trackRole(sel.type), splitChar);
      if (!wordsArray?.[sel.wordIndex]) continue;

      const lineOffset = sel.lineIndex - minLineIndex;
      if (!(lineOffset in lineLanguages)) {
        const translit = lineTransliteration(line);
        const translations = line.languages?.translations;
        if (translit || (translations && Object.keys(translations).length > 0)) {
          const totalMain = drawnSyllables(line, "main", splitChar).length;
          const totalBg = drawnSyllables(line, "bg", splitChar).length;
          const copiedMain = copiedByTrack.get(`${sel.lineIndex}:word`)?.size ?? 0;
          const copiedBg = copiedByTrack.get(`${sel.lineIndex}:bg`)?.size ?? 0;
          lineLanguages[lineOffset] = {
            ...(translit && { transliteration: { language: translit.language, origin: translit.origin } }),
            ...(translations && Object.keys(translations).length > 0 && { translations }),
            wholeLine: copiedMain === totalMain && copiedBg === totalBg,
          };
        }
      }

      const piece = pieceOf(drawnPieces(line, languageSide(sel.type), splitChar), wordsArray[sel.wordIndex]);
      entries.push({
        word: copiedSyllable(wordsArray, sel.wordIndex, copiedByTrack.get(`${sel.lineIndex}:${sel.type}`) ?? new Set()),
        lineOffset,
        trackType: sel.type,
        ...(piece && { piece }),
      });
    }

    if (entries.length === 0) return;

    entries.sort((a, b) => a.lineOffset - b.lineOffset || a.word.begin - b.word.begin);

    const clipboard: ClipboardData = {
      entries,
      ...(Object.keys(lineLanguages).length > 0 && { lineLanguages }),
    };
    const sourceInstance = selectedBannerInstance(lines, selectedWords);
    if (sourceInstance) {
      clipboard.sourceInstance = sourceInstance;
    } else {
      const candidateLines = buildCandidateLines(lines, selectedWords);
      if (candidateLines) clipboard.candidateLines = candidateLines;
    }

    useTimelineStore.getState().setClipboard(clipboard);
    toast(
      sourceInstance
        ? `Copied linked instance (${pluralize(entries.length, "word")})`
        : `Copied ${pluralize(entries.length, "word")}`,
    );
  }, [lines]);

  const handleCut = useCallback(() => {
    handleCopy();
    deleteSelectedWords();
  }, [handleCopy]);

  const handlePaste = useCallback(() => {
    const { clipboard, pasteMode } = useTimelineStore.getState();
    if (!clipboard || clipboard.entries.length === 0) return;

    if (pasteMode.status === "preview") {
      useTimelineStore.getState().setPasteMode({ status: "idle" });
    } else {
      useTimelineStore.getState().setPasteMode({ status: "preview", clipboard });
    }
  }, []);

  return { handleCopy, handleCut, handlePaste };
}

// -- Exports ------------------------------------------------------------------

export { useTimelineClipboard };
