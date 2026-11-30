package server

import (
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"sync"
	"time"
)

const (
	mcpProtocolVersion = "2025-03-26"
	mcpCallTimeout     = 30 * time.Second
	agentPingInterval  = 20 * time.Second
	maxMCPBodyBytes    = 4 << 20
)

type agentSession struct {
	id        string
	token     string
	calls     chan []byte
	tools     []json.RawMessage
	project   json.RawMessage
	hasProj   bool
	projectID string
	focused   bool
}

type mcpRelay struct {
	mu       sync.RWMutex
	sessions map[string]*agentSession
	pending  map[string]chan json.RawMessage
}

func newMCPRelay() *mcpRelay {
	return &mcpRelay{
		sessions: make(map[string]*agentSession),
		pending:  make(map[string]chan json.RawMessage),
	}
}

func randomHex(n int) string {
	b := make([]byte, n)
	_, _ = rand.Read(b)
	return hex.EncodeToString(b)
}

func (r *mcpRelay) addSession() *agentSession {
	s := &agentSession{
		id:    randomHex(16),
		token: randomHex(16),
		calls: make(chan []byte, 16),
	}
	r.mu.Lock()
	r.sessions[s.id] = s
	r.mu.Unlock()
	return s
}

func (r *mcpRelay) removeSession(id string) {
	r.mu.Lock()
	delete(r.sessions, id)
	r.mu.Unlock()
}

func (r *mcpRelay) authSession(id, token string) (*agentSession, bool) {
	r.mu.RLock()
	defer r.mu.RUnlock()
	s, ok := r.sessions[id]
	if !ok || s.token != token {
		return nil, false
	}
	return s, true
}

// AgentConnect streams SSE events ("ready", "call") to a connected Composer tab.
func (h *Handlers) AgentConnect(w http.ResponseWriter, req *http.Request) {
	flusher, ok := w.(http.Flusher)
	if !ok {
		http.Error(w, "streaming unsupported", http.StatusInternalServerError)
		return
	}

	relay := h.getMCPRelay()
	sess := relay.addSession()
	defer relay.removeSession(sess.id)

	w.Header().Set("Content-Type", "text/event-stream")
	w.Header().Set("Cache-Control", "no-cache")
	w.Header().Set("Connection", "keep-alive")
	w.WriteHeader(http.StatusOK)

	readyPayload, _ := json.Marshal(map[string]string{
		"sessionId": sess.id,
		"token":     sess.token,
	})
	_, _ = fmt.Fprintf(w, "event: ready\ndata: %s\n\n", readyPayload)
	flusher.Flush()

	ticker := time.NewTicker(agentPingInterval)
	defer ticker.Stop()

	for {
		select {
		case <-req.Context().Done():
			return
		case payload := <-sess.calls:
			_, _ = fmt.Fprintf(w, "event: call\ndata: %s\n\n", payload)
			flusher.Flush()
		case <-ticker.C:
			_, _ = io.WriteString(w, ": ping\n\n")
			flusher.Flush()
		}
	}
}

// AgentState receives tool definitions and open project state from a Composer tab.
func (h *Handlers) AgentState(w http.ResponseWriter, req *http.Request) {
	var body struct {
		SessionID string            `json:"sessionId"`
		Token     string            `json:"token"`
		Tools     []json.RawMessage `json:"tools"`
		Project   json.RawMessage   `json:"project"`
		Focused   bool              `json:"focused"`
	}
	if err := json.NewDecoder(io.LimitReader(req.Body, maxMCPBodyBytes)).Decode(&body); err != nil {
		http.Error(w, "invalid json", http.StatusBadRequest)
		return
	}

	relay := h.getMCPRelay()
	relay.mu.Lock()
	sess, ok := relay.sessions[body.SessionID]
	if !ok || sess.token != body.Token {
		relay.mu.Unlock()
		http.Error(w, "unauthorized", http.StatusUnauthorized)
		return
	}
	sess.tools = body.Tools
	sess.focused = body.Focused
	sess.project = body.Project
	sess.hasProj = len(body.Project) > 0 && string(body.Project) != "null"
	sess.projectID = ""
	if sess.hasProj {
		var meta struct {
			ProjectID string `json:"projectId"`
		}
		if json.Unmarshal(body.Project, &meta) == nil {
			sess.projectID = meta.ProjectID
		}
	}
	relay.mu.Unlock()

	w.WriteHeader(http.StatusNoContent)
}

// AgentResult receives the result of a tool call executed by a Composer tab.
func (h *Handlers) AgentResult(w http.ResponseWriter, req *http.Request) {
	var body struct {
		SessionID string          `json:"sessionId"`
		Token     string          `json:"token"`
		CallID    string          `json:"callId"`
		Result    json.RawMessage `json:"result"`
	}
	if err := json.NewDecoder(io.LimitReader(req.Body, maxMCPBodyBytes)).Decode(&body); err != nil {
		http.Error(w, "invalid json", http.StatusBadRequest)
		return
	}

	relay := h.getMCPRelay()
	if _, ok := relay.authSession(body.SessionID, body.Token); !ok {
		http.Error(w, "unauthorized", http.StatusUnauthorized)
		return
	}

	relay.mu.Lock()
	ch, ok := relay.pending[body.CallID]
	if ok {
		delete(relay.pending, body.CallID)
	}
	relay.mu.Unlock()

	if ok {
		select {
		case ch <- body.Result:
		default:
		}
	}
	w.WriteHeader(http.StatusNoContent)
}

type rpcRequest struct {
	JSONRPC string          `json:"jsonrpc"`
	ID      json.RawMessage `json:"id,omitempty"`
	Method  string          `json:"method"`
	Params  json.RawMessage `json:"params,omitempty"`
}

func writeRPCResult(w http.ResponseWriter, id json.RawMessage, result any) {
	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(map[string]any{
		"jsonrpc": "2.0",
		"id":      id,
		"result":  result,
	})
}

func writeRPCError(w http.ResponseWriter, id json.RawMessage, code int, message string) {
	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(map[string]any{
		"jsonrpc": "2.0",
		"id":      id,
		"error": map[string]any{
			"code":    code,
			"message": message,
		},
	})
}

func mcpTextResult(text string, isError bool) map[string]any {
	res := map[string]any{
		"content": []map[string]string{{"type": "text", "text": text}},
	}
	if isError {
		res["isError"] = true
	}
	return res
}

var listProjectsToolDef = json.RawMessage(`{
	"name": "list_projects",
	"title": "List projects",
	"description": "List the projects currently open in connected Composer tabs.",
	"inputSchema": {"type": "object", "properties": {}},
	"annotations": {"readOnlyHint": true}
}`)

// MCP handles Streamable HTTP JSON-RPC 2.0 requests from MCP clients.
func (h *Handlers) MCP(w http.ResponseWriter, req *http.Request) {
	if req.Method == http.MethodDelete {
		w.WriteHeader(http.StatusNoContent)
		return
	}
	if req.Method == http.MethodGet {
		http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
		return
	}

	var rpc rpcRequest
	if err := json.NewDecoder(io.LimitReader(req.Body, maxMCPBodyBytes)).Decode(&rpc); err != nil {
		writeRPCError(w, json.RawMessage("null"), -32700, "parse error")
		return
	}

	// Notifications have no id and expect 202 Accepted.
	if len(rpc.ID) == 0 || string(rpc.ID) == "null" {
		w.WriteHeader(http.StatusAccepted)
		return
	}

	switch rpc.Method {
	case "initialize":
		var params struct {
			ProtocolVersion string `json:"protocolVersion"`
		}
		_ = json.Unmarshal(rpc.Params, &params)
		ver := mcpProtocolVersion
		if params.ProtocolVersion != "" {
			ver = params.ProtocolVersion
		}
		writeRPCResult(w, rpc.ID, map[string]any{
			"protocolVersion": ver,
			"capabilities": map[string]any{
				"tools": map[string]any{"listChanged": true},
			},
			"serverInfo": map[string]any{
				"name":    "composer-bridge",
				"version": h.Bridge,
			},
		})
	case "ping":
		writeRPCResult(w, rpc.ID, map[string]any{})
	case "tools/list":
		writeRPCResult(w, rpc.ID, map[string]any{
			"tools": h.getMCPRelay().listTools(),
		})
	case "tools/call":
		h.handleMCPToolCall(w, req, rpc)
	default:
		writeRPCError(w, rpc.ID, -32601, fmt.Sprintf("method not found: %s", rpc.Method))
	}
}

func (r *mcpRelay) listTools() []json.RawMessage {
	r.mu.RLock()
	defer r.mu.RUnlock()

	tools := []json.RawMessage{listProjectsToolDef}
	seen := map[string]bool{"list_projects": true}
	for _, s := range r.sessions {
		for _, raw := range s.tools {
			var meta struct {
				Name string `json:"name"`
			}
			if json.Unmarshal(raw, &meta) != nil || meta.Name == "" || seen[meta.Name] {
				continue
			}
			seen[meta.Name] = true
			tools = append(tools, raw)
		}
	}
	return tools
}

func (r *mcpRelay) listProjects() []map[string]any {
	r.mu.RLock()
	defer r.mu.RUnlock()

	var out []map[string]any
	for _, s := range r.sessions {
		if !s.hasProj {
			continue
		}
		var proj map[string]any
		if json.Unmarshal(s.project, &proj) != nil {
			continue
		}
		proj["focused"] = s.focused
		out = append(out, proj)
	}
	if out == nil {
		out = []map[string]any{}
	}
	return out
}

func (r *mcpRelay) pickSession(projectID string) (*agentSession, string) {
	r.mu.RLock()
	defer r.mu.RUnlock()

	if len(r.sessions) == 0 {
		return nil, "No Composer tab is connected. Open Composer and enable 'Let AI agents edit through Composer Bridge' in Settings."
	}

	var withProject []*agentSession
	for _, s := range r.sessions {
		if !s.hasProj {
			continue
		}
		if projectID != "" && s.projectID == projectID {
			return s, ""
		}
		withProject = append(withProject, s)
	}

	if projectID != "" {
		return nil, fmt.Sprintf("No connected Composer tab has projectId %q open. Call list_projects first.", projectID)
	}
	if len(withProject) == 0 {
		return nil, "No project is currently open in Composer."
	}
	if len(withProject) == 1 {
		return withProject[0], ""
	}
	for _, s := range withProject {
		if s.focused {
			return s, ""
		}
	}
	return nil, "Multiple projects are open in Composer. Call list_projects and pass projectId."
}

func (h *Handlers) handleMCPToolCall(w http.ResponseWriter, req *http.Request, rpc rpcRequest) {
	var params struct {
		Name      string          `json:"name"`
		Arguments json.RawMessage `json:"arguments"`
	}
	if err := json.Unmarshal(rpc.Params, &params); err != nil || params.Name == "" {
		writeRPCError(w, rpc.ID, -32602, "invalid params")
		return
	}

	relay := h.getMCPRelay()
	if params.Name == "list_projects" {
		data, _ := json.MarshalIndent(relay.listProjects(), "", " ")
		writeRPCResult(w, rpc.ID, mcpTextResult(string(data), false))
		return
	}

	var args struct {
		ProjectID string `json:"projectId"`
	}
	if len(params.Arguments) > 0 {
		_ = json.Unmarshal(params.Arguments, &args)
	}

	sess, errMsg := relay.pickSession(args.ProjectID)
	if sess == nil {
		writeRPCResult(w, rpc.ID, mcpTextResult(errMsg, true))
		return
	}

	callID := randomHex(12)
	ch := make(chan json.RawMessage, 1)
	relay.mu.Lock()
	relay.pending[callID] = ch
	relay.mu.Unlock()
	defer func() {
		relay.mu.Lock()
		delete(relay.pending, callID)
		relay.mu.Unlock()
	}()

	payload, _ := json.Marshal(map[string]any{
		"callId":    callID,
		"name":      params.Name,
		"arguments": json.RawMessage(params.Arguments),
	})

	select {
	case sess.calls <- payload:
	default:
		writeRPCResult(w, rpc.ID, mcpTextResult("Composer tab is busy; try again.", true))
		return
	}

	timer := time.NewTimer(mcpCallTimeout)
	defer timer.Stop()

	select {
	case result := <-ch:
		writeRPCResult(w, rpc.ID, result)
	case <-timer.C:
		writeRPCResult(w, rpc.ID, mcpTextResult("Timed out waiting for Composer tab to respond.", true))
	case <-req.Context().Done():
	}
}
