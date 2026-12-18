package discordrpc

import (
	"os"
	"strings"
)

// DefaultClientID is the Discord Application ID used for Rich Presence.
// Replace this placeholder with your Application ID from https://discord.com/developers/applications
// or override it at runtime with the COMPOSER_DISCORD_CLIENT_ID environment variable.
const DefaultClientID = "1583435128061829253"

// ResolveClientID returns the active Discord Application ID, preferring the
// COMPOSER_DISCORD_CLIENT_ID environment variable over DefaultClientID.
func ResolveClientID() string {
	if env := strings.TrimSpace(os.Getenv("COMPOSER_DISCORD_CLIENT_ID")); env != "" {
		return env
	}
	return DefaultClientID
}

// IsConfiguredClientID reports whether id looks like a real Discord Application ID
// rather than an empty string or the unconfigured placeholder.
func IsConfiguredClientID(id string) bool {
	trimmed := strings.TrimSpace(id)
	if trimmed == "" || strings.HasPrefix(trimmed, "YOUR_") {
		return false
	}
	return true
}

// Activity describes the Discord Rich Presence payload sent from the frontend.
type Activity struct {
	Type       int    `json:"type,omitempty"`
	Details    string `json:"details"`
	State      string `json:"state"`
	LargeImage string `json:"largeImage,omitempty"`
	LargeText  string `json:"largeText,omitempty"`
	SmallImage string `json:"smallImage,omitempty"`
	SmallText  string `json:"smallText,omitempty"`
	StartTime  int64  `json:"startTime,omitempty"`
	EndTime    int64  `json:"endTime,omitempty"`
}
