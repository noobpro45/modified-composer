import { buildDiscordPresence } from "@/domain/discord/presence";
import { useAudioStore } from "@/stores/audio";
import { useProjectStore } from "@/stores/project";
import { useSettingsStore } from "@/stores/settings";
import { SettingsSectionRows } from "@/ui/settings/settings-section-rows";
import { cn } from "@/utils/cn";
import { useEffect, useMemo, useState } from "react";

// -- Constants ----------------------------------------------------------------

const SAMPLE_METADATA = {
  title: "Bohemian Rhapsody",
  artists: ["Queen"],
  album: "A Night at the Opera",
  duration: 355,
};
const SAMPLE_VIDEO_ID = "fJ9rUzIMcZQ";
const SAMPLE_CURRENT_SEC = 52;
const SAMPLE_DURATION_SEC = 225;

// -- Helpers ------------------------------------------------------------------

function formatClock(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

// -- Preview Card -------------------------------------------------------------

const DiscordPresencePreview: React.FC = () => {
  const enabled = useSettingsStore((s) => s.discordRichPresence);
  const showSongDetails = useSettingsStore((s) => s.discordShowSongDetails);
  const showCoverArt = useSettingsStore((s) => s.discordShowCoverArt);
  const showTimestamps = useSettingsStore((s) => s.discordShowTimestamps);
  const splitCharacter = useSettingsStore((s) => s.splitCharacter);

  const metadata = useProjectStore((s) => s.metadata);
  const activeTab = useProjectStore((s) => s.activeTab);
  const lines = useProjectStore((s) => s.lines);
  const source = useAudioStore((s) => s.source);
  const duration = useAudioStore((s) => s.duration);

  const hasOpenSong = metadata.title.trim().length > 0;
  const previewMetadata = hasOpenSong ? metadata : SAMPLE_METADATA;
  const videoId =
    source?.type === "youtube"
      ? source.videoId
      : metadata.thumbnailForVideoId || (hasOpenSong ? undefined : SAMPLE_VIDEO_ID);
  const [libraryCoverUrl, setLibraryCoverUrl] = useState<string | undefined>(undefined);

  useEffect(() => {
    const getTrack = window.go?.app?.App?.GetTrack;
    if (!videoId || !getTrack) {
      setLibraryCoverUrl(undefined);
      return;
    }
    let cancelled = false;
    void getTrack(videoId)
      .then((track) => {
        if (!cancelled) setLibraryCoverUrl(track?.thumbnail_url || undefined);
      })
      .catch(() => {
        if (!cancelled) setLibraryCoverUrl(undefined);
      });
    return () => {
      cancelled = true;
    };
  }, [videoId]);

  const previewDuration = duration > 0 ? duration : SAMPLE_DURATION_SEC;
  const previewCurrent = Math.min(SAMPLE_CURRENT_SEC, previewDuration * 0.35);

  const presence = useMemo(
    () =>
      buildDiscordPresence({
        screen: "editor",
        activeTab: hasOpenSong ? activeTab : "preview",
        metadata: previewMetadata,
        lines: hasOpenSong ? lines : [],
        splitCharacter,
        youtubeVideoId: videoId,
        coverArtUrl: libraryCoverUrl,
        isPlaying: true,
        currentTime: previewCurrent,
        duration: previewDuration,
        nowMs: 1_700_000_000_000,
        options: {
          showSongDetails,
          showCoverArt,
          showTimestamps,
        },
      }),
    [
      hasOpenSong,
      activeTab,
      previewMetadata,
      lines,
      splitCharacter,
      videoId,
      libraryCoverUrl,
      previewCurrent,
      previewDuration,
      showSongDetails,
      showCoverArt,
      showTimestamps,
    ],
  );

  const isExternalCover = Boolean(presence.largeImage?.startsWith("https://"));
  const progressPct = previewDuration > 0 ? Math.round((previewCurrent / previewDuration) * 100) : 0;

  return (
    <div
      className={cn(
        "mb-4 rounded-xl border border-composer-border bg-composer-bg-dark/80 p-3.5 transition-opacity",
        !enabled && "opacity-50",
      )}
    >
      <div className="mb-2.5 flex items-center justify-between text-[11px] font-semibold tracking-wide text-composer-text-muted">
        <span>Listening to Composer</span>
        {!enabled && <span className="rounded bg-composer-surface px-1.5 py-0.5 text-[10px]">Off</span>}
      </div>

      <div className="flex items-start gap-3">
        <div className="relative h-16 w-16 shrink-0">
          <img
            src={isExternalCover ? presence.largeImage : "/logo.svg"}
            alt={presence.largeText ?? "Composer"}
            className="h-16 w-16 rounded-lg object-cover bg-composer-surface"
          />
          {isExternalCover && (
            <img
              src="/logo.svg"
              alt="Composer"
              className="absolute -right-1 -bottom-1 h-5 w-5 rounded-full border-2 border-composer-bg-dark bg-composer-bg-dark"
            />
          )}
        </div>

        <div className="min-w-0 flex-1">
          <div className="truncate text-sm font-semibold text-composer-text">{presence.details}</div>
          <div className="truncate text-xs text-composer-text-muted">{presence.state}</div>
          {presence.largeText && (
            <div className="truncate text-xs text-composer-text-muted/80">{presence.largeText}</div>
          )}

          {presence.startTime !== undefined && presence.endTime !== undefined && (
            <div className="mt-2 flex items-center gap-2 text-[11px] tabular-nums text-composer-text-muted">
              <span>{formatClock(previewCurrent)}</span>
              <div className="h-1 flex-1 overflow-hidden rounded-full bg-composer-surface">
                <div className="h-full rounded-full bg-composer-text/80" style={{ width: `${progressPct}%` }} />
              </div>
              <span>{formatClock(previewDuration)}</span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

// -- Section ------------------------------------------------------------------

const DiscordSection: React.FC = () => (
  <div className="pt-3">
    <DiscordPresencePreview />
    <SettingsSectionRows section="discord" />
  </div>
);

// -- Exports ------------------------------------------------------------------

export { DiscordSection };
