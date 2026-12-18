//go:build windows

package discordrpc

import (
	"fmt"
	"io"
	"os"
)

const maxIPCSlots = 10

func ipcPipePath(slot int) string {
	return fmt.Sprintf(`\\.\pipe\discord-ipc-%d`, slot)
}

func dialIPC() (io.ReadWriteCloser, error) {
	var lastErr error
	for slot := 0; slot < maxIPCSlots; slot++ {
		f, err := os.OpenFile(ipcPipePath(slot), os.O_RDWR, 0)
		if err == nil {
			return f, nil
		}
		lastErr = err
	}
	if lastErr == nil {
		lastErr = os.ErrNotExist
	}
	return nil, fmt.Errorf("discord ipc not available: %w", lastErr)
}

func probeIPC() bool {
	for slot := 0; slot < maxIPCSlots; slot++ {
		if _, err := os.Stat(ipcPipePath(slot)); err == nil {
			return true
		}
	}
	return false
}
