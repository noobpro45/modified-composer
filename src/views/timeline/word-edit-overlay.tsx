import { setLanguageFields } from "@braccato/insync/commands/languages";
import { typeWordText } from "@braccato/insync/commands/word-structure";
import { withAlignedTransliteration } from "@braccato/insync/language-align";
import { lineTransliteration } from "@braccato/insync/language-line-languages";
import { pieceOf, trackPieces } from "@braccato/insync/language-pieces";
import { drawnSyllables } from "@braccato/insync/line-drawn-track";
import { backgroundTrack, mainTrack, timedSyllables, trackRole } from "@braccato/insync/line-track";
import { addressOf } from "@braccato/insync/selection-resolve";
import { FloatingPortal } from "@floating-ui/react";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { wordTransliterationEdit } from "@/domain/language/word-transliteration-edit";
import { cancelNextFrame, nextFrame } from "@/lib/frame-loop";
import { noteGuideSignal } from "@/lib/guide-signals";
import { useProjectStore } from "@/stores/project";
import { getSplitCharacter } from "@/utils/split-character";
import { useTimelineStore } from "@/views/timeline/timeline-store";
import { wordBlockId } from "@/views/timeline/word-block-id";

// -- Types --------------------------------------------------------------------

interface WordEditOverlayProps {
  lineId: string;
  syllableId: string;
  type: "word" | "bg";
  scrollContainerRef: React.RefObject<HTMLDivElement | null>;
}

// -- Component ----------------------------------------------------------------

const WordEditOverlay: React.FC<WordEditOverlayProps> = ({ lineId, syllableId, type, scrollContainerRef }) => {
  const inputRef = useRef<HTMLInputElement>(null);
  const transliterationInputRef = useRef<HTMLInputElement>(null);
  const lines = useProjectStore((s) => s.lines);
  const sourceLanguage = useProjectStore((s) => s.metadata.language);
  const textVariant = useTimelineStore((s) => s.textVariant);
  const clearEditingWord = useTimelineStore((s) => s.clearEditingWord);

  const splitChar = getSplitCharacter();
  const line = lines.find((l) => l.id === lineId);
  const role = trackRole(type);
  const wordsArray = line ? drawnSyllables(line, role, splitChar) : undefined;
  const wordIndex = wordsArray?.findIndex((candidate) => candidate.id === syllableId) ?? -1;
  const word = wordsArray?.[wordIndex];

  const initialTransliteration = useMemo(() => {
    if (!line || !word) return "";
    const trans = lineTransliteration(line);
    if (!trans) return "";
    if (type === "word" && timedSyllables(mainTrack(line)).length === 0) return trans.main.text;
    if (type === "bg" && timedSyllables(backgroundTrack(line)).length === 0) return trans.bg?.text ?? "";
    const aligned = withAlignedTransliteration(line, splitChar);
    const pieces = trackPieces(aligned, role === "main" ? "main" : "bg");
    return pieceOf(pieces, word)?.text ?? "";
  }, [line, word, type, role, splitChar]);

  const [pos, setPos] = useState<{ top: number; left: number; width: number } | null>(null);

  useLayoutEffect(() => {
    const container = scrollContainerRef.current;
    if (!container || !word) return;

    const key = wordBlockId(lineId, type, wordIndex);
    const zoom = useTimelineStore.getState().zoom;
    const expectedLeft = word.begin * zoom;

    const findAndPosition = () => {
      const wordEl = container.querySelector(`[data-word-block][id="${CSS.escape(key)}"]`) as HTMLElement | null;
      if (!wordEl) return false;
      const elLeft = Number.parseFloat(wordEl.style.left || "0");
      if (Math.abs(elLeft - expectedLeft) > 1) return false;
      const rect = wordEl.getBoundingClientRect();
      setPos({ top: rect.top - 32, left: rect.left, width: Math.max(rect.width, 80) });
      return true;
    };

    const followScroll = () => {
      findAndPosition();
    };
    container.addEventListener("scroll", followScroll, { passive: true });
    const frame = findAndPosition()
      ? null
      : nextFrame(() => {
          if (!findAndPosition()) clearEditingWord();
        });
    return () => {
      container.removeEventListener("scroll", followScroll);
      if (frame !== null) cancelNextFrame(frame);
    };
  }, [lineId, wordIndex, type, word, scrollContainerRef, clearEditingWord]);

  const isPlaced = pos !== null;
  useEffect(() => {
    if (!isPlaced) return;
    const frame = nextFrame(() => {
      const target = textVariant === "transliteration" ? transliterationInputRef.current : inputRef.current;
      target?.focus();
      target?.select();
    });
    return () => cancelNextFrame(frame);
  }, [isPlaced, textVariant]);

  const handleCommit = useCallback(() => {
    if (!line || !word) return;
    const wordValue = inputRef.current?.value.trim() ?? word.text;
    const transValue = transliterationInputRef.current?.value.trim() ?? initialTransliteration;

    const wordChanged = textVariant !== "transliteration" && wordValue.length > 0 && wordValue !== word.text;
    const transChanged =
      textVariant !== "original" && transValue.length > 0 && transValue !== initialTransliteration.trim();

    if (wordChanged || transChanged) {
      const store = useProjectStore.getState();
      if (wordChanged) {
        store.commit(typeWordText(addressOf(line, type, word), wordValue));
      }
      if (transChanged) {
        const targetLine = wordChanged ? useProjectStore.getState().lines.find((l) => l.id === lineId) : line;
        if (targetLine) {
          const patch = wordTransliterationEdit(targetLine, word.id, type, transValue, splitChar, sourceLanguage);
          store.commit(setLanguageFields(lineId, patch));
        }
      }
      noteGuideSignal("timeline.editText");
    }
    clearEditingWord();
  }, [line, word, type, lineId, textVariant, initialTransliteration, splitChar, sourceLanguage, clearEditingWord]);

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent) => {
      e.stopPropagation();
      if (e.key === "Enter") {
        handleCommit();
      } else if (e.key === "Escape") {
        clearEditingWord();
      }
    },
    [handleCommit, clearEditingWord],
  );

  const handleContainerBlur = useCallback(
    (e: React.FocusEvent<HTMLElement>) => {
      if (e.currentTarget.contains(e.relatedTarget)) return;
      handleCommit();
    },
    [handleCommit],
  );

  if (!word || !pos) return null;

  const inputClass =
    "w-full px-2 py-1.5 text-sm text-composer-text bg-composer-bg border border-composer-border rounded-lg cursor-text focus:outline-none focus:border-composer-accent";

  return (
    <FloatingPortal>
      <div
        onBlur={handleContainerBlur}
        className="fixed layer-floating flex flex-col gap-1"
        style={{
          top: textVariant === "both" ? Math.max(8, pos.top - 36) : pos.top,
          left: pos.left,
          width: Math.max(pos.width, textVariant === "both" ? 120 : 80),
        }}
      >
        {textVariant !== "transliteration" && (
          <input
            ref={inputRef}
            type="text"
            aria-label="Edit word"
            defaultValue={word.text}
            onKeyDown={handleKeyDown}
            className={inputClass}
          />
        )}
        {textVariant !== "original" && (
          <input
            ref={transliterationInputRef}
            type="text"
            aria-label="Edit transliteration"
            placeholder="Transliteration"
            defaultValue={initialTransliteration}
            onKeyDown={handleKeyDown}
            className={inputClass}
          />
        )}
      </div>
    </FloatingPortal>
  );
};

// -- Exports ------------------------------------------------------------------

export { WordEditOverlay };
