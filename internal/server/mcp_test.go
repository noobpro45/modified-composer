package server

import (
	"bufio"
	"bytes"
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"
)

func postJSON(t *testing.T, url string, body any) *http.Response {
	t.Helper()
	data, err := json.Marshal(body)
	if err != nil {
		t.Fatalf("marshal body: %v", err)
	}
	resp, err := http.Post(url, "application/json", bytes.NewReader(data))
	if err != nil {
		t.Fatalf("POST %s: %v", url, err)
	}
	return resp
}

func readSSEEvent(t *testing.T, r *bufio.Reader) (string, string) {
	t.Helper()
	var eventName, data string
	for {
		line, err := r.ReadString('\n')
		if err != nil {
			t.Fatalf("read SSE: %v", err)
		}
		line = strings.TrimRight(line, "\r\n")
		if line == "" {
			if eventName != "" || data != "" {
				return eventName, data
			}
			continue
		}
		if strings.HasPrefix(line, "event: ") {
			eventName = strings.TrimPrefix(line, "event: ")
		} else if strings.HasPrefix(line, "data: ") {
			data = strings.TrimPrefix(line, "data: ")
		}
	}
}

func TestMCPRelay_EndToEnd(t *testing.T) {
	h := &Handlers{Bridge: "test-1.0"}
	srv := httptest.NewServer(h.Router())
	defer srv.Close()

	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()

	req, err := http.NewRequestWithContext(ctx, http.MethodGet, srv.URL+"/agent/connect", nil)
	if err != nil {
		t.Fatalf("new request: %v", err)
	}
	sseResp, err := http.DefaultClient.Do(req)
	if err != nil {
		t.Fatalf("connect SSE: %v", err)
	}
	defer sseResp.Body.Close()

	reader := bufio.NewReader(sseResp.Body)
	ev, data := readSSEEvent(t, reader)
	if ev != "ready" {
		t.Fatalf("expected ready event, got %q", ev)
	}
	var keys struct {
		SessionID string `json:"sessionId"`
		Token     string `json:"token"`
	}
	if err := json.Unmarshal([]byte(data), &keys); err != nil || keys.SessionID == "" || keys.Token == "" {
		t.Fatalf("invalid ready payload: %s (%v)", data, err)
	}

	stateResp := postJSON(t, srv.URL+"/agent/state", map[string]any{
		"sessionId": keys.SessionID,
		"token":     keys.Token,
		"focused":   true,
		"project": map[string]any{
			"projectId": "proj-1",
			"title":     "Test Song",
			"lineCount": 10,
		},
		"tools": []map[string]any{
			{"name": "get_project", "description": "Get project", "inputSchema": map[string]any{"type": "object"}},
		},
	})
	stateResp.Body.Close()
	if stateResp.StatusCode != http.StatusNoContent {
		t.Fatalf("agent/state status = %d, want 204", stateResp.StatusCode)
	}

	// Test tools/list includes list_projects and get_project.
	listResp := postJSON(t, srv.URL+"/mcp", map[string]any{
		"jsonrpc": "2.0",
		"id":      1,
		"method":  "tools/list",
	})
	defer listResp.Body.Close()
	var listRPC struct {
		Result struct {
			Tools []struct {
				Name string `json:"name"`
			} `json:"tools"`
		} `json:"result"`
	}
	if err := json.NewDecoder(listResp.Body).Decode(&listRPC); err != nil {
		t.Fatalf("decode tools/list: %v", err)
	}
	if len(listRPC.Result.Tools) != 2 {
		t.Fatalf("expected 2 tools, got %+v", listRPC.Result.Tools)
	}

	// Respond to the forwarded tool call in a goroutine.
	go func() {
		evName, callData := readSSEEvent(t, reader)
		if evName != "call" {
			return
		}
		var call struct {
			CallID string `json:"callId"`
			Name   string `json:"name"`
		}
		if json.Unmarshal([]byte(callData), &call) != nil {
			return
		}
		res := postJSON(t, srv.URL+"/agent/result", map[string]any{
			"sessionId": keys.SessionID,
			"token":     keys.Token,
			"callId":    call.CallID,
			"result": map[string]any{
				"content": []map[string]string{{"type": "text", "text": "ok-from-tab"}},
			},
		})
		res.Body.Close()
	}()

	callResp := postJSON(t, srv.URL+"/mcp", map[string]any{
		"jsonrpc": "2.0",
		"id":      2,
		"method":  "tools/call",
		"params": map[string]any{
			"name":      "get_project",
			"arguments": map[string]any{},
		},
	})
	defer callResp.Body.Close()
	var callRPC struct {
		Result struct {
			Content []struct {
				Text string `json:"text"`
			} `json:"content"`
		} `json:"result"`
	}
	if err := json.NewDecoder(callResp.Body).Decode(&callRPC); err != nil {
		t.Fatalf("decode tools/call: %v", err)
	}
	if len(callRPC.Result.Content) != 1 || callRPC.Result.Content[0].Text != "ok-from-tab" {
		t.Fatalf("unexpected tool result: %+v", callRPC.Result)
	}
}
