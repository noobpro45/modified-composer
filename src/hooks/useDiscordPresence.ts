import { useEffect } from "react";
import { toast } from "sonner";
import { buildDiscordPresence, type PresenceScreen } from "@/domain/discord/presence";
import { useAudioStore } from "@/stores/audio";
import { useProjectStore } from "@/stores/project";
import { useSettingsStore } from "@/stores/settings";
import { isDesktop } from "@/utils/platform";
import { discordrpc } from "@/wailsjs/go/models";

// -- Constants ----------------------------------------------------------------

const INTRO_SEEN_KEY = "composer-discord-rpc-intro-seen";
const INTRO_DURATION_MS = 10_000;
const PRESENCE_DEBOUNCE_MS = 1_500;
const SEEK_JUMP_THRESHOLD_SEC = 1.5;

// -- Helpers ------------------------------------------------------------------

function hasSeenDiscordIntro(): boolean {
  try {
    return window.localStorage.getItem(INTRO_SEEN_KEY) === "1";
  } catch (err) {
    console.warn("Failed to read Discord intro flag:", err);
    return true;
  }
}

function markDiscordIntroSeen(): void {
  try {
    window.localStorage.setItem(INTRO_SEEN_KEY, "1");
  } catch (err) {
    console.warn("Failed to persist Discord intro flag:", err);
  }
}

function pushPresence(screen: PresenceScreen): void {
  const app = window.go?.app?.App;
  if (!app?.SetDiscordPresence) return;

  const { activeTab, metadata, lines } = useProjectStore.getState();
  const { source, isPlaying, currentTime, duration } = useAudioStore.getState();
  const { splitCharacter, discordShowSongDetails, discordShowCoverArt, discordShowTimestamps } =
    useSettingsStore.getState();

  const youtubeVideoId = source?.type === "youtube" ? source.videoId : metadata.thumbnailForVideoId;

  const activity = buildDiscordPresence({
    screen,
    activeTab,
    metadata,
    lines,
    splitCharacter,
    youtubeVideoId,
    isPlaying,
    currentTime,
    duration,
    nowMs: Date.now(),
    options: {
      showSongDetails: discordShowSongDetails,
      showCoverArt: discordShowCoverArt,
      showTimestamps: discordShowTimestamps,
    },
  });

  void app.SetDiscordPresence(discordrpc.Activity.createFrom(activity)).catch((err: unknown) => {
    console.warn("Discord Rich Presence update failed:", err);
  });
}

function clearPresence(): void {
  const app = window.go?.app?.App;
  if (!app?.ClearDiscordPresence) return;
  void app.ClearDiscordPresence().catch((err: unknown) => {
    console.warn("Discord Rich Presence clear failed:", err);
  });
}

// -- Hook ---------------------------------------------------------------------

function useDiscordPresence(screen: PresenceScreen): void {
  const enabled = useSettingsStore((s) => s.discordRichPresence);

  useEffect(() => {
    if (!isDesktop() || enabled || hasSeenDiscordIntro()) return;
    const isDiscordRunning = window.go?.app?.App?.IsDiscordRunning;
    if (!isDiscordRunning) return;

    let cancelled = false;
    void isDiscordRunning()
      .then((running) => {
        if (cancelled || !running || useSettingsStore.getState().discordRichPresence) return;
        markDiscordIntroSeen();
        toast("Discord Rich Presence available", {
          description: "Share the song you are editing on your Discord profile.",
          duration: INTRO_DURATION_MS,
          action: {
            label: "Turn on",
            onClick: () => useSettingsStore.getState().set("discordRichPresence", true),
          },
        });
      })
      .catch((err: unknown) => {
        console.warn("Failed to check Discord status:", err);
      });

    return () => {
      cancelled = true;
    };
  }, [enabled]);

  useEffect(() => {
    if (!isDesktop()) return;
    if (!enabled) {
      clearPresence();
      return;
    }

    let timerId: number | null = null;
    const schedule = () => {
      if (timerId !== null) window.clearTimeout(timerId);
      timerId = window.setTimeout(() => {
        timerId = null;
        pushPresence(screen);
      }, PRESENCE_DEBOUNCE_MS);
    };

    pushPresence(screen);

    const unsubProject = useProjectStore.subscribe((next, prev) => {
      if (next.metadata !== prev.metadata || next.activeTab !== prev.activeTab || next.lines !== prev.lines) {
        schedule();
      }
    });

    const unsubAudio = useAudioStore.subscribe((next, prev) => {
      const playbackChanged =
        next.isPlaying !== prev.isPlaying || next.duration !== prev.duration || next.source !== prev.source;
      const jumpedWhilePlaying =
        next.isPlaying && prev.isPlaying && Math.abs(next.currentTime - prev.currentTime) > SEEK_JUMP_THRESHOLD_SEC;
      if (playbackChanged || jumpedWhilePlaying) {
        schedule();
      }
    });

    const unsubSettings = useSettingsStore.subscribe((next, prev) => {
      const discordOptionChanged =
        next.discordShowSongDetails !== prev.discordShowSongDetails ||
        next.discordShowCoverArt !== prev.discordShowCoverArt ||
        next.discordShowTimestamps !== prev.discordShowTimestamps;
      if (discordOptionChanged) {
        if (timerId !== null) {
          window.clearTimeout(timerId);
          timerId = null;
        }
        pushPresence(screen);
        return;
      }
      if (next.splitCharacter !== prev.splitCharacter) {
        schedule();
      }
    });

    const handleResume = () => {
      if (document.visibilityState === "visible") {
        pushPresence(screen);
      }
    };
    document.addEventListener("visibilitychange", handleResume);
    window.addEventListener("focus", handleResume);

    return () => {
      if (timerId !== null) window.clearTimeout(timerId);
      document.removeEventListener("visibilitychange", handleResume);
      window.removeEventListener("focus", handleResume);
      unsubProject();
      unsubAudio();
      unsubSettings();
    };
  }, [enabled, screen]);
}

// -- Exports ------------------------------------------------------------------

export { useDiscordPresence };
