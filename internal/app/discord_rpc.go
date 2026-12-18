package app

import (
	"strings"

	"github.com/better-lyrics/composer-bridge/internal/discordrpc"
)

const (
	ytThumbPrefix       = "https://i.ytimg.com/vi/"
	maxDiscordImageLen  = 256
)

// IsDiscordRunning reports whether a local Discord desktop client IPC socket
// or named pipe is currently reachable on this machine.
func (a *App) IsDiscordRunning() bool {
	if a.discordRPC == nil {
		return false
	}
	return a.discordRPC.IsDiscordRunning()
}

// SetDiscordPresence updates the local Discord Rich Presence activity.
// When LargeImage is a YouTube fallback thumbnail, it upgrades to the 1:1
// ThumbnailURL stored in the local library if available.
func (a *App) SetDiscordPresence(act discordrpc.Activity) error {
	if a.discordRPC == nil {
		return nil
	}
	act.LargeImage = a.resolveDiscordCoverImage(act.LargeImage)
	return a.discordRPC.SetActivity(act)
}

// ClearDiscordPresence clears any active Discord Rich Presence for this app.
func (a *App) ClearDiscordPresence() error {
	if a.discordRPC == nil {
		return nil
	}
	return a.discordRPC.ClearActivity()
}

func (a *App) resolveDiscordCoverImage(largeImage string) string {
	if a.library == nil || !strings.HasPrefix(largeImage, ytThumbPrefix) {
		return largeImage
	}
	rest := strings.TrimPrefix(largeImage, ytThumbPrefix)
	videoID, _, ok := strings.Cut(rest, "/")
	if !ok || videoID == "" {
		return largeImage
	}
	track, err := a.library.GetTrack(videoID)
	if err != nil || track == nil {
		return largeImage
	}
	thumb := strings.TrimSpace(track.ThumbnailURL)
	if !strings.HasPrefix(thumb, "https://") || len(thumb) > maxDiscordImageLen || strings.Contains(thumb, "/hqdefault.jpg") {
		return largeImage
	}
	return thumb
}
