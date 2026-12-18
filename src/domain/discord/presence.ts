import type { LyricLine } from "@braccato/insync/line";
import { syncProgress } from "@braccato/insync/line-sync-progress";
import type { ProjectMetadata } from "@braccato/insync/metadata";
import type { ProjectTab } from "@/domain/project/tab";

// -- Types --------------------------------------------------------------------

type PresenceScreen = "library" | "editor" | "unison";

interface DiscordPresenceOptions {
  showSongDetails: boolean;
  showCoverArt: boolean;
  showTimestamps: boolean;
}

interface DiscordPresenceInput {
  screen: PresenceScreen;
  activeTab: ProjectTab;
  metadata: ProjectMetadata;
  lines: readonly LyricLine[];
  splitCharacter: string;
  youtubeVideoId?: string;
  coverArtUrl?: string;
  isPlaying: boolean;
  currentTime: number;
  duration: number;
  nowMs: number;
  options: DiscordPresenceOptions;
}

interface DiscordPresenceActivity {
  type: number;
  details: string;
  state: string;
  largeImage?: string;
  largeText?: string;
  smallImage?: string;
  smallText?: string;
  startTime?: number;
  endTime?: number;
}

// -- Constants ----------------------------------------------------------------

const LISTENING_ACTIVITY_TYPE = 2;
const MAX_FIELD_LENGTH = 128;
const MAX_IMAGE_URL_LENGTH = 256;
const MIN_FIELD_LENGTH = 2;
const ELLIPSIS = "...";
const DEFAULT_LARGE_IMAGE = "composer-logo";
const DEFAULT_LARGE_TEXT = "Composer";

const DEFAULT_PRESENCE_OPTIONS: DiscordPresenceOptions = {
  showSongDetails: true,
  showCoverArt: true,
  showTimestamps: true,
};

const TAB_ACTIVITY_LABELS: Record<ProjectTab, string> = {
  import: "Importing lyrics & audio",
  edit: "Editing lyrics",
  languages: "Translating & romanizing",
  sync: "Syncing lyrics",
  timeline: "Refining timeline",
  preview: "Previewing synced lyrics",
  export: "Exporting TTML",
};

// -- Helpers ------------------------------------------------------------------

function clampDiscordField(value: string): string {
  const trimmed = value.trim();
  if (trimmed.length === 0) return "";
  if (trimmed.length < MIN_FIELD_LENGTH) return `${trimmed} `;
  if (trimmed.length <= MAX_FIELD_LENGTH) return trimmed;
  return `${trimmed.slice(0, MAX_FIELD_LENGTH - ELLIPSIS.length)}${ELLIPSIS}`;
}

function formatArtists(artists: readonly string[]): string {
  return artists
    .map((name) => name.trim())
    .filter((name) => name.length > 0)
    .join(", ");
}

function formatEditorState(activeTab: ProjectTab, lines: readonly LyricLine[], splitCharacter: string): string {
  const label = TAB_ACTIVITY_LABELS[activeTab];
  if (activeTab !== "sync" && activeTab !== "timeline") return label;
  const { done, total } = syncProgress(lines, "line", splitCharacter);
  if (total === 0) return label;
  return `${label} (${done}/${total})`;
}

function youtubeCoverUrl(videoId: string): string {
  return `https://i.ytimg.com/vi/${encodeURIComponent(videoId)}/mqdefault.jpg`;
}

function resolveCoverImageUrl(coverArtUrl: string | undefined, videoId: string | undefined): string | undefined {
  const custom = coverArtUrl?.trim();
  if (
    custom &&
    custom.startsWith("https://") &&
    custom.length <= MAX_IMAGE_URL_LENGTH &&
    !custom.includes("/hqdefault.jpg")
  ) {
    return custom;
  }
  return videoId ? youtubeCoverUrl(videoId) : undefined;
}

// -- Derivation ---------------------------------------------------------------

function buildDiscordPresence(input: DiscordPresenceInput): DiscordPresenceActivity {
  if (input.screen === "library") {
    return {
      type: LISTENING_ACTIVITY_TYPE,
      details: "Browsing projects",
      state: "Library",
      largeImage: DEFAULT_LARGE_IMAGE,
    };
  }

  if (input.screen === "unison") {
    return {
      type: LISTENING_ACTIVITY_TYPE,
      details: "Browsing Unison",
      state: "Community lyrics",
      largeImage: DEFAULT_LARGE_IMAGE,
    };
  }

  const { options } = input;
  const videoId = input.youtubeVideoId?.trim() || undefined;
  const resolvedCover =
    options.showSongDetails && options.showCoverArt ? resolveCoverImageUrl(input.coverArtUrl, videoId) : undefined;
  const useExternalCover = Boolean(resolvedCover);
  const tabActivity = clampDiscordField(formatEditorState(input.activeTab, input.lines, input.splitCharacter));
  const title = input.metadata.title.trim();
  const artist = formatArtists(input.metadata.artists);

  const activity: DiscordPresenceActivity = {
    type: LISTENING_ACTIVITY_TYPE,
    details: options.showSongDetails ? clampDiscordField(title || "Untitled project") : "Editing a project",
    state: options.showSongDetails && artist ? clampDiscordField(artist) : tabActivity,
    largeImage: resolvedCover ?? DEFAULT_LARGE_IMAGE,
    ...(options.showSongDetails && artist ? { largeText: tabActivity } : {}),
  };

  const hasDuration = Number.isFinite(input.duration) && input.duration > 0;
  if (useExternalCover) {
    activity.smallImage = DEFAULT_LARGE_IMAGE;
    activity.smallText = DEFAULT_LARGE_TEXT;
  } else if (input.isPlaying && hasDuration) {
    activity.smallImage = "play";
    activity.smallText = "Playing";
  } else if (hasDuration) {
    activity.smallImage = "pause";
    activity.smallText = "Paused";
  }

  if (options.showTimestamps && input.isPlaying && hasDuration && Number.isFinite(input.currentTime)) {
    const clamped = Math.max(0, Math.min(input.currentTime, input.duration));
    const nowSec = input.nowMs / 1000;
    activity.startTime = Math.floor(nowSec - clamped);
    activity.endTime = Math.floor(nowSec + (input.duration - clamped));
  }

  return activity;
}

// -- Exports ------------------------------------------------------------------

export { buildDiscordPresence, clampDiscordField, DEFAULT_PRESENCE_OPTIONS, LISTENING_ACTIVITY_TYPE };
export type { DiscordPresenceActivity, DiscordPresenceInput, DiscordPresenceOptions, PresenceScreen };
