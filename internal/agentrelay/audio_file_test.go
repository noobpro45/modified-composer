package agentrelay

import (
	"bytes"
	"encoding/base64"
	"encoding/json"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestSaveAudioBlocksWritesFileAndPreservesOriginal(t *testing.T) {
	dir := t.TempDir()
	wav := []byte("RIFFfakewavdata")
	raw, _ := json.Marshal(map[string]any{
		"content": []map[string]any{
			{"type": "audio", "data": base64.StdEncoding.EncodeToString(wav), "mimeType": "audio/wav"},
			{"type": "text", "text": "metadata"},
		},
	})

	out := saveAudioToDir(dir, "listen", raw)

	var parsed struct {
		Content []map[string]any `json:"content"`
	}
	if err := json.Unmarshal(out, &parsed); err != nil {
		t.Fatalf("unmarshal output: %v", err)
	}
	if len(parsed.Content) != 3 {
		t.Fatalf("expected 3 content blocks, got %d", len(parsed.Content))
	}
	if parsed.Content[0]["type"] != "audio" {
		t.Fatalf("original audio block must stay intact, got %v", parsed.Content[0])
	}
	note, _ := parsed.Content[2]["text"].(string)
	if !strings.Contains(note, dir) || !strings.Contains(note, ".wav") {
		t.Fatalf("expected saved wav path in text note, got %q", note)
	}

	entries, err := os.ReadDir(dir)
	if err != nil || len(entries) != 1 {
		t.Fatalf("expected 1 saved file in %s, got %d (err %v)", dir, len(entries), err)
	}
	gotBytes, err := os.ReadFile(filepath.Join(dir, entries[0].Name()))
	if err != nil || !bytes.Equal(gotBytes, wav) {
		t.Fatalf("saved bytes mismatch: got %q, err %v", gotBytes, err)
	}
}

func TestSaveAudioBlocksLeavesTextOnlyResultUntouched(t *testing.T) {
	raw := json.RawMessage(`{"content":[{"type":"text","text":"hello"}]}`)
	out := saveAudioToDir(t.TempDir(), "get_project", raw)
	if !bytes.Equal(raw, out) {
		t.Fatalf("expected text-only result unchanged, got %s", out)
	}
}
