// -- Types --------------------------------------------------------------------

interface DiscordSettings {
  discordRichPresence: boolean;
  discordShowSongDetails: boolean;
  discordShowCoverArt: boolean;
  discordShowTimestamps: boolean;
}

// -- Defaults -----------------------------------------------------------------

const DISCORD_SETTING_DEFAULTS: DiscordSettings = {
  discordRichPresence: false,
  discordShowSongDetails: true,
  discordShowCoverArt: true,
  discordShowTimestamps: true,
};

// -- Exports ------------------------------------------------------------------

export { DISCORD_SETTING_DEFAULTS };
export type { DiscordSettings };
