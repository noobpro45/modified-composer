//go:build !windows

package discordrpc

import (
	"fmt"
	"io"
	"net"
	"os"
	"path/filepath"
	"time"
)

const (
	maxIPCSlots    = 10
	ipcDialTimeout = 2 * time.Second
)

func candidateSocketDirs() []string {
	seen := make(map[string]struct{})
	var dirs []string
	add := func(dir string) {
		if dir == "" {
			return
		}
		if _, ok := seen[dir]; ok {
			return
		}
		seen[dir] = struct{}{}
		dirs = append(dirs, dir)
	}
	for _, env := range []string{"XDG_RUNTIME_DIR", "TMPDIR", "TMP", "TEMP"} {
		base := os.Getenv(env)
		if base == "" {
			continue
		}
		add(base)
		add(filepath.Join(base, "app", "com.discordapp.Discord"))
		add(filepath.Join(base, "snap.discord"))
	}
	add("/tmp")
	return dirs
}

func dialIPC() (io.ReadWriteCloser, error) {
	var lastErr error
	for _, dir := range candidateSocketDirs() {
		for slot := 0; slot < maxIPCSlots; slot++ {
			path := filepath.Join(dir, fmt.Sprintf("discord-ipc-%d", slot))
			conn, err := net.DialTimeout("unix", path, ipcDialTimeout)
			if err == nil {
				return conn, nil
			}
			lastErr = err
		}
	}
	if lastErr == nil {
		lastErr = os.ErrNotExist
	}
	return nil, fmt.Errorf("discord ipc not available: %w", lastErr)
}

func probeIPC() bool {
	for _, dir := range candidateSocketDirs() {
		for slot := 0; slot < maxIPCSlots; slot++ {
			path := filepath.Join(dir, fmt.Sprintf("discord-ipc-%d", slot))
			if _, err := os.Stat(path); err == nil {
				return true
			}
		}
	}
	return false
}
