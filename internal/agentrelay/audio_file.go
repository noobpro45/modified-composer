package agentrelay

import (
	"bytes"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"log/slog"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"time"
)

const (
	audioDirName        = "composer-mcp-audio"
	maxCachedAudioFiles = 20
)

type audioContentBlock struct {
	Type     string `json:"type"`
	Data     string `json:"data"`
	MimeType string `json:"mimeType"`
}

func audioExtension(mimeType string) string {
	switch strings.ToLower(strings.TrimSpace(mimeType)) {
	case "audio/mpeg", "audio/mp3":
		return ".mp3"
	case "audio/ogg":
		return ".ogg"
	case "audio/flac":
		return ".flac"
	case "audio/mp4", "audio/m4a", "audio/aac":
		return ".m4a"
	default:
		return ".wav"
	}
}

func sanitizeFilePart(s string) string {
	var b strings.Builder
	for _, r := range s {
		if (r >= 'a' && r <= 'z') || (r >= 'A' && r <= 'Z') || (r >= '0' && r <= '9') || r == '-' || r == '_' {
			b.WriteRune(r)
		}
	}
	if b.Len() == 0 {
		return "clip"
	}
	return b.String()
}

func pruneAudioDir(dir string) {
	entries, err := os.ReadDir(dir)
	if err != nil || len(entries) <= maxCachedAudioFiles {
		return
	}
	type fileInfo struct {
		path    string
		modTime time.Time
	}
	files := make([]fileInfo, 0, len(entries))
	for _, entry := range entries {
		if entry.IsDir() {
			continue
		}
		info, err := entry.Info()
		if err != nil {
			continue
		}
		files = append(files, fileInfo{
			path:    filepath.Join(dir, entry.Name()),
			modTime: info.ModTime(),
		})
	}
	if len(files) <= maxCachedAudioFiles {
		return
	}
	sort.Slice(files, func(i, j int) bool { return files[i].modTime.Before(files[j].modTime) })
	for _, f := range files[:len(files)-maxCachedAudioFiles] {
		if err := os.Remove(f.path); err != nil {
			slog.Warn("remove old mcp audio clip", "path", f.path, "err", err)
		}
	}
}

func saveAudioToDir(dir, toolName string, raw json.RawMessage) json.RawMessage {
	if !bytes.Contains(raw, []byte(`"audio"`)) {
		return raw
	}
	var envelope map[string]json.RawMessage
	if err := json.Unmarshal(raw, &envelope); err != nil {
		return raw
	}
	rawContent, ok := envelope["content"]
	if !ok {
		return raw
	}
	var blocks []json.RawMessage
	if err := json.Unmarshal(rawContent, &blocks); err != nil {
		return raw
	}

	var savedPaths []string
	for _, rawBlock := range blocks {
		var block audioContentBlock
		if err := json.Unmarshal(rawBlock, &block); err != nil || block.Type != "audio" || block.Data == "" {
			continue
		}
		decoded, err := base64.StdEncoding.DecodeString(block.Data)
		if err != nil {
			slog.Warn("decode mcp audio clip", "tool", toolName, "err", err)
			continue
		}
		if err := os.MkdirAll(dir, 0o700); err != nil {
			slog.Warn("create mcp audio dir", "dir", dir, "err", err)
			return raw
		}
		name := fmt.Sprintf("%s-%d%s", sanitizeFilePart(toolName), time.Now().UnixNano(), audioExtension(block.MimeType))
		path := filepath.Join(dir, name)
		if err := os.WriteFile(path, decoded, 0o600); err != nil {
			slog.Warn("write mcp audio clip", "path", path, "err", err)
			continue
		}
		savedPaths = append(savedPaths, path)
	}
	if len(savedPaths) == 0 {
		return raw
	}
	pruneAudioDir(dir)

	for _, path := range savedPaths {
		note, err := json.Marshal(map[string]string{
			"type": "text",
			"text": fmt.Sprintf("Audio clip saved to %s (read this file directly to listen if your MCP client does not pass inline audio).", path),
		})
		if err != nil {
			continue
		}
		blocks = append(blocks, note)
	}
	updatedContent, err := json.Marshal(blocks)
	if err != nil {
		return raw
	}
	envelope["content"] = updatedContent
	updated, err := json.Marshal(envelope)
	if err != nil {
		return raw
	}
	return updated
}

// saveAudioBlocks writes any inline audio blocks to a local temp directory and
// appends a text block pointing to each saved path, while leaving the original
// audio blocks intact for clients that support inline MCP audio.
func saveAudioBlocks(toolName string, raw json.RawMessage) json.RawMessage {
	return saveAudioToDir(filepath.Join(os.TempDir(), audioDirName), toolName, raw)
}
