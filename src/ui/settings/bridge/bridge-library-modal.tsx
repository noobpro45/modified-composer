import { IconLoader2, IconMusic, IconSearch, IconTrash } from "@tabler/icons-react";
import type React from "react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { useConfirm } from "@/stores/confirm-store";
import { Button } from "@/ui/button";
import { IconButton } from "@/ui/icon-button";
import { INPUT_STYLES } from "@/ui/input-styles";
import { Modal } from "@/ui/modal";
import { Scroll } from "@/ui/scroll";
import { Select } from "@/ui/select";
import { cn } from "@/utils/cn";
import { ClearThumbCache, DeleteTrack, ListTracks } from "@/wailsjs/go/app/App";
import type { library } from "@/wailsjs/go/models";

interface BridgeLibraryModalProps {
  isOpen: boolean;
  onClose: () => void;
  listenPort: number;
  onChanged?: () => void;
}

const SORT_OPTIONS = [
  { value: "recent", label: "Recently imported" },
  { value: "title", label: "Title" },
  { value: "size", label: "Largest" },
];

function formatDuration(seconds: number): string {
  if (!seconds || seconds <= 0) return "";
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${mins}:${String(secs).padStart(2, "0")}`;
}

function formatTrackBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return "";
  const units = ["B", "KB", "MB", "GB"];
  const i = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  return `${(bytes / 1024 ** i).toFixed(i === 0 ? 0 : 1)} ${units[i]}`;
}

const TrackThumb: React.FC<{ videoId: string; port: number; fallbackUrl?: string }> = ({
  videoId,
  port,
  fallbackUrl,
}) => {
  const candidates = useMemo(() => {
    const encoded = encodeURIComponent(videoId);
    const urls = [`/thumb/${encoded}`];
    if (port > 0) urls.push(`http://localhost:${port}/thumb/${encoded}`);
    if (fallbackUrl) urls.push(fallbackUrl);
    return urls;
  }, [videoId, port, fallbackUrl]);
  const [attempt, setAttempt] = useState(0);

  if (attempt >= candidates.length) {
    return (
      <div className="size-11 shrink-0 rounded-md bg-white/[0.04] border border-(--edge) flex items-center justify-center text-composer-text-muted">
        <IconMusic size={16} />
      </div>
    );
  }

  return (
    <img
      src={candidates[attempt]}
      alt=""
      loading="lazy"
      onError={() => setAttempt((prev) => prev + 1)}
      className="size-11 shrink-0 rounded-md object-cover bg-white/[0.04] border border-(--edge)"
    />
  );
};

export const BridgeLibraryModal: React.FC<BridgeLibraryModalProps> = ({ isOpen, onClose, listenPort, onChanged }) => {
  const confirm = useConfirm();
  const [loading, setLoading] = useState(false);
  const [tracks, setTracks] = useState<library.Track[]>([]);
  const [query, setQuery] = useState("");
  const [sortBy, setSortBy] = useState("recent");
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [clearingThumbs, setClearingThumbs] = useState(false);

  const loadTracks = useCallback(async () => {
    setLoading(true);
    try {
      const list = await ListTracks();
      setTracks(list ?? []);
    } catch {
      toast.error("Failed to load library");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (isOpen) void loadTracks();
  }, [isOpen, loadTracks]);

  const filteredTracks = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = q
      ? tracks.filter(
          (t) =>
            t.title?.toLowerCase().includes(q) ||
            t.artist?.toLowerCase().includes(q) ||
            t.album?.toLowerCase().includes(q) ||
            t.video_id?.toLowerCase().includes(q),
        )
      : [...tracks];

    if (sortBy === "title") {
      list.sort((a, b) => (a.title || a.video_id).localeCompare(b.title || b.video_id));
    } else if (sortBy === "size") {
      list.sort((a, b) => (b.audio_size || 0) - (a.audio_size || 0));
    } else {
      list.sort((a, b) => (b.imported_at || 0) - (a.imported_at || 0));
    }
    return list;
  }, [tracks, query, sortBy]);

  const handleDelete = async (track: library.Track) => {
    const label = track.title || track.video_id;
    const ok = await confirm({
      title: "Remove this track?",
      description: `"${label}" and its cached audio and thumbnail files will be deleted. Your lyrics projects are unaffected.`,
      confirmLabel: "Remove",
      variant: "destructive",
    });
    if (!ok) return;

    setDeletingId(track.video_id);
    try {
      await DeleteTrack(track.video_id);
      setTracks((prev) => prev.filter((item) => item.video_id !== track.video_id));
      toast.success("Removed from library");
      onChanged?.();
    } catch (error) {
      toast.error(`Failed to remove track: ${error instanceof Error ? error.message : String(error)}`);
    } finally {
      setDeletingId(null);
    }
  };

  const handleClearThumbs = async () => {
    const ok = await confirm({
      title: "Clear thumbnail cache?",
      description: "All cached album art files will be deleted. They will be downloaded again when needed.",
      confirmLabel: "Clear",
      variant: "destructive",
    });
    if (!ok) return;

    setClearingThumbs(true);
    try {
      await ClearThumbCache();
      toast.success("Thumbnail cache cleared");
      onChanged?.();
    } catch (error) {
      toast.error(`Failed to clear thumbnails: ${error instanceof Error ? error.message : String(error)}`);
    } finally {
      setClearingThumbs(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Library"
      className="max-w-[860px] w-[92vw]"
      headerAccessory={<span className="text-xs text-composer-text-muted tabular-nums">{tracks.length} tracks</span>}
      headerActions={
        <div className="flex items-center gap-2">
          <div className="relative">
            <IconSearch
              size={14}
              className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-composer-text-muted"
            />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search title, artist, album"
              aria-label="Search library"
              className={cn(INPUT_STYLES, "h-8 w-52 pl-8 text-xs")}
            />
          </div>
          <Select value={sortBy} onChange={setSortBy} options={SORT_OPTIONS} />
          <Button
            size="sm"
            variant="ghost"
            hasIcon
            onClick={() => void handleClearThumbs()}
            disabled={clearingThumbs}
            className="h-8 text-xs whitespace-nowrap"
          >
            <IconTrash size={13} />
            {clearingThumbs ? "Clearing…" : "Clear thumbnails"}
          </Button>
        </div>
      }
      bodyClassName="p-0"
    >
      <Scroll className="h-[480px]">
        {loading && tracks.length === 0 ? (
          <div className="flex items-center justify-center h-full text-xs text-composer-text-muted gap-2 py-12">
            <IconLoader2 size={14} className="animate-spin" />
            Loading library…
          </div>
        ) : filteredTracks.length === 0 ? (
          <div className="flex items-center justify-center h-full text-xs text-composer-text-muted py-12">
            {query.trim() ? "No tracks match your search." : "No cached tracks in library."}
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 p-4 pr-5">
            {filteredTracks.map((track) => {
              const duration = formatDuration(track.duration_sec);
              const size = formatTrackBytes(track.audio_size);
              const meta = [duration, size].filter(Boolean).join(" · ");

              return (
                <div
                  key={track.video_id}
                  className="group flex items-center gap-3 p-2.5 rounded-md bg-(--well) border border-(--edge) min-w-0 hover:bg-white/[0.04] transition-colors"
                >
                  <TrackThumb videoId={track.video_id} port={listenPort} fallbackUrl={track.thumbnail_url} />
                  <div className="flex flex-col gap-0.5 min-w-0 flex-1">
                    <span
                      className="text-[13px] font-medium text-composer-text truncate"
                      title={track.title || track.video_id}
                    >
                      {track.title || track.video_id}
                    </span>
                    <span className="text-[11px] text-composer-text-muted truncate">
                      {track.artist || "Unknown artist"}
                    </span>
                    {meta && <span className="text-[11px] font-mono text-(--muted) tabular-nums">{meta}</span>}
                  </div>
                  <IconButton
                    label={`Delete ${track.title || track.video_id}`}
                    variant="ghost"
                    disabled={deletingId === track.video_id}
                    onClick={() => void handleDelete(track)}
                    icon={
                      deletingId === track.video_id ? (
                        <IconLoader2 size={14} className="animate-spin" />
                      ) : (
                        <IconTrash size={14} />
                      )
                    }
                    className="size-7 shrink-0 text-composer-text-muted hover:text-red-400 opacity-70 group-hover:opacity-100"
                  />
                </div>
              );
            })}
          </div>
        )}
      </Scroll>
    </Modal>
  );
};
