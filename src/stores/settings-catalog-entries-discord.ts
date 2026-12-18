import type { SettingEntry } from "@/stores/settings-catalog";
import { isDesktop } from "@/utils/platform";

// -- Catalog ------------------------------------------------------------------

const DISCORD_CATALOG_ENTRIES = {
  discordRichPresence: {
    section: "discord",
    label: "Show Discord Rich Presence",
    description: "Share your Composer activity on your Discord profile.",
    keywords: ["discord", "rpc", "presence", "status", "activity"],
    settingKey: "discordRichPresence",
    visibleWhen: () => isDesktop(),
  },
  discordShowSongDetails: {
    section: "discord",
    label: "Show song title and artist",
    description: "Display the current song title, artist, and album. Turn off to show a generic editing status.",
    keywords: ["discord", "privacy", "hide", "title", "artist", "song"],
    settingKey: "discordShowSongDetails",
    visibleWhen: (state) => isDesktop() && state.discordRichPresence,
  },
  discordShowCoverArt: {
    section: "discord",
    label: "Show cover art",
    description: "Use the YouTube thumbnail as the main image with a small Composer badge.",
    keywords: ["discord", "cover", "artwork", "thumbnail", "image", "youtube"],
    settingKey: "discordShowCoverArt",
    visibleWhen: (state) => isDesktop() && state.discordRichPresence && state.discordShowSongDetails,
  },
  discordShowTimestamps: {
    section: "discord",
    label: "Show playback progress",
    description: "Display a live progress bar on Discord while audio is playing.",
    keywords: ["discord", "timestamp", "timer", "progress", "playback"],
    settingKey: "discordShowTimestamps",
    visibleWhen: (state) => isDesktop() && state.discordRichPresence,
  },
} as const satisfies Record<string, SettingEntry>;

// -- Exports ------------------------------------------------------------------

export { DISCORD_CATALOG_ENTRIES };
