package app

import (
	"os"
	"path/filepath"
)

// DeleteTrack removes the track's cached audio and thumbnail files (if present)
// and deletes its row from library.db.
func (a *App) DeleteTrack(videoID string) error {
	track, err := a.library.GetTrack(videoID)
	if err != nil {
		return err
	}
	if track.AudioPath != "" {
		if rmErr := os.Remove(track.AudioPath); rmErr != nil && !os.IsNotExist(rmErr) {
			return rmErr
		}
	}
	if track.ThumbPath != "" {
		if rmErr := os.Remove(track.ThumbPath); rmErr != nil && !os.IsNotExist(rmErr) {
			return rmErr
		}
	}
	return a.library.RemoveTrack(videoID)
}

// ClearThumbCache deletes all cached thumbnail files inside thumbDir.
func (a *App) ClearThumbCache() error {
	entries, err := os.ReadDir(a.thumbDir)
	if err != nil {
		if os.IsNotExist(err) {
			return nil
		}
		return err
	}
	for _, entry := range entries {
		if entry.IsDir() {
			continue
		}
		if rmErr := os.Remove(filepath.Join(a.thumbDir, entry.Name())); rmErr != nil && !os.IsNotExist(rmErr) {
			return rmErr
		}
	}
	return nil
}
