import { describe, expect, it } from "vitest";
import {
  buildDiscordPresence,
  clampDiscordField,
  DEFAULT_PRESENCE_OPTIONS,
  type DiscordPresenceInput,
  LISTENING_ACTIVITY_TYPE,
} from "@/domain/discord/presence";
import { createLine } from "@/test/factories";

function makeInput(overrides: Partial<DiscordPresenceInput> = {}): DiscordPresenceInput {
  return {
    screen: "editor",
    activeTab: "sync",
    metadata: { title: "Bohemian Rhapsody", artists: ["Queen"], album: "A Night at the Opera", duration: 0 },
    lines: [],
    splitCharacter: "|",
    isPlaying: false,
    currentTime: 0,
    duration: 0,
    nowMs: 1_700_000_000_000,
    options: DEFAULT_PRESENCE_OPTIONS,
    ...overrides,
  };
}

describe("buildDiscordPresence", () => {
  it("reports library and unison screens as Listening without song details", () => {
    expect(buildDiscordPresence(makeInput({ screen: "library" }))).toMatchObject({
      type: LISTENING_ACTIVITY_TYPE,
      details: "Browsing projects",
      state: "Library",
      largeImage: "composer-logo",
    });
    expect(buildDiscordPresence(makeInput({ screen: "unison" }))).toMatchObject({
      type: LISTENING_ACTIVITY_TYPE,
      details: "Browsing Unison",
      state: "Community lyrics",
    });
  });

  it("orders title, artist, and tab activity cleanly with cover art and timestamps when playing", () => {
    const lines = [
      createLine({ text: "Is this the real life", begin: 1, end: 3 }),
      createLine({ text: "Is this just fantasy" }),
    ];
    const presence = buildDiscordPresence(
      makeInput({
        lines,
        youtubeVideoId: "fJ9rUzIMcZQ",
        isPlaying: true,
        currentTime: 30,
        duration: 210,
      }),
    );

    expect(presence).toEqual({
      type: LISTENING_ACTIVITY_TYPE,
      details: "Bohemian Rhapsody",
      state: "Queen",
      largeImage: "https://i.ytimg.com/vi/fJ9rUzIMcZQ/mqdefault.jpg",
      largeText: "Syncing lyrics (1/2)",
      smallImage: "composer-logo",
      smallText: "Composer",
      startTime: 1_699_999_970,
      endTime: 1_700_000_180,
    });
  });

  it("prefers a 1:1 library coverArtUrl over the YouTube mqdefault fallback", () => {
    const squareCover = "https://lh3.googleusercontent.com/abc=w1024-h1024-l90-rj";
    const presence = buildDiscordPresence(
      makeInput({
        youtubeVideoId: "fJ9rUzIMcZQ",
        coverArtUrl: squareCover,
      }),
    );

    expect(presence.largeImage).toBe(squareCover);
    expect(presence.smallImage).toBe("composer-logo");
  });

  it("hides song title, artist, and cover art in privacy mode", () => {
    const presence = buildDiscordPresence(
      makeInput({
        youtubeVideoId: "fJ9rUzIMcZQ",
        isPlaying: true,
        currentTime: 10,
        duration: 180,
        options: {
          ...DEFAULT_PRESENCE_OPTIONS,
          showSongDetails: false,
        },
      }),
    );

    expect(presence.details).toBe("Editing a project");
    expect(presence.state).toBe("Syncing lyrics");
    expect(presence.largeImage).toBe("composer-logo");
    expect(presence.largeText).toBeUndefined();
    expect(presence.startTime).toBeDefined();
  });

  it("promotes tab activity to state when artist is missing and respects toggles", () => {
    const presence = buildDiscordPresence(
      makeInput({
        activeTab: "preview",
        youtubeVideoId: "fJ9rUzIMcZQ",
        metadata: { title: "", artists: [], album: "", duration: 0 },
        isPlaying: true,
        currentTime: 15,
        duration: 180,
        options: {
          showSongDetails: true,
          showCoverArt: false,
          showTimestamps: false,
        },
      }),
    );

    expect(presence.details).toBe("Untitled project");
    expect(presence.state).toBe("Previewing synced lyrics");
    expect(presence.largeImage).toBe("composer-logo");
    expect(presence.largeText).toBeUndefined();
    expect(presence.startTime).toBeUndefined();
    expect(presence.endTime).toBeUndefined();
  });

  it("clamps fields to Discord's 2-128 character limits", () => {
    expect(clampDiscordField("A")).toBe("A ");
    const longTitle = "x".repeat(200);
    const clamped = clampDiscordField(longTitle);
    expect(clamped.length).toBe(128);
    expect(clamped.endsWith("...")).toBe(true);
  });
});
