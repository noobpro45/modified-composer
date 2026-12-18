package discordrpc

import (
	"bytes"
	"encoding/json"
	"errors"
	"io"
	"testing"
)

type mockIPC struct {
	written      bytes.Buffer
	responses    bytes.Buffer
	closed       bool
	failOnWrites int
	writeCalls   int
}

func (m *mockIPC) queueResponse(t *testing.T, opcode uint32, payload any) {
	t.Helper()
	if err := writeFrame(&m.responses, opcode, payload); err != nil {
		t.Fatalf("queue response: %v", err)
	}
}

func (m *mockIPC) Read(p []byte) (int, error) {
	if m.responses.Len() == 0 {
		return 0, io.EOF
	}
	return m.responses.Read(p)
}

func (m *mockIPC) Write(p []byte) (int, error) {
	m.writeCalls++
	if m.failOnWrites > 0 && m.writeCalls >= m.failOnWrites {
		return 0, errors.New("broken pipe")
	}
	return m.written.Write(p)
}

func (m *mockIPC) Close() error {
	m.closed = true
	return nil
}

func readAllFrames(t *testing.T, data []byte) ([]uint32, [][]byte) {
	t.Helper()
	r := bytes.NewReader(data)
	var ops []uint32
	var bodies [][]byte
	for r.Len() > 0 {
		op, body, err := readFrame(r)
		if err != nil {
			t.Fatalf("readFrame: %v", err)
		}
		ops = append(ops, op)
		bodies = append(bodies, body)
	}
	return ops, bodies
}

func TestClientSetActivityHandshakeAndDedup(t *testing.T) {
	mock := &mockIPC{}
	mock.queueResponse(t, opFrame, map[string]any{"evt": "READY"})
	mock.queueResponse(t, opFrame, map[string]any{"cmd": "SET_ACTIVITY"})

	c := NewClient("123456789012345678")
	c.dial = func() (io.ReadWriteCloser, error) { return mock, nil }

	act := Activity{
		Type:       2,
		Details:    "Bohemian Rhapsody - Queen",
		State:      "Syncing lyrics (12/40 lines)",
		LargeImage: "composer-logo",
		LargeText:  "Composer",
		StartTime:  1700000000,
		EndTime:    1700000355,
	}

	if err := c.SetActivity(act); err != nil {
		t.Fatalf("SetActivity first call: %v", err)
	}
	// Identical activity should be deduplicated without writing another frame.
	if err := c.SetActivity(act); err != nil {
		t.Fatalf("SetActivity second call: %v", err)
	}

	ops, bodies := readAllFrames(t, mock.written.Bytes())
	if len(ops) != 2 {
		t.Fatalf("expected 2 frames (handshake + set activity), got %d", len(ops))
	}
	if ops[0] != opHandshake || ops[1] != opFrame {
		t.Fatalf("unexpected opcodes: %v", ops)
	}

	var hs handshakePayload
	if err := json.Unmarshal(bodies[0], &hs); err != nil {
		t.Fatalf("unmarshal handshake: %v", err)
	}
	if hs.Version != 1 || hs.ClientID != "123456789012345678" {
		t.Fatalf("unexpected handshake: %+v", hs)
	}

	var frame setActivityFrame
	if err := json.Unmarshal(bodies[1], &frame); err != nil {
		t.Fatalf("unmarshal activity frame: %v", err)
	}
	if frame.Cmd != "SET_ACTIVITY" || frame.Args.Activity == nil {
		t.Fatalf("unexpected activity frame: %+v", frame)
	}
	if frame.Args.Activity.Type != 2 || frame.Args.Activity.Details != act.Details || frame.Args.Activity.State != act.State {
		t.Fatalf("unexpected activity type/details/state: %+v", frame.Args.Activity)
	}
	if frame.Args.Activity.Timestamps == nil || frame.Args.Activity.Timestamps.End != act.EndTime {
		t.Fatalf("unexpected timestamps: %+v", frame.Args.Activity.Timestamps)
	}
}

func TestClientClearAndClose(t *testing.T) {
	mock := &mockIPC{}
	mock.queueResponse(t, opFrame, map[string]any{"evt": "READY"})
	mock.queueResponse(t, opFrame, map[string]any{"cmd": "SET_ACTIVITY"})
	mock.queueResponse(t, opFrame, map[string]any{"cmd": "SET_ACTIVITY"})

	c := NewClient("123456789012345678")
	c.dial = func() (io.ReadWriteCloser, error) { return mock, nil }

	if err := c.SetActivity(Activity{Details: "Song", State: "Editing"}); err != nil {
		t.Fatalf("SetActivity: %v", err)
	}
	if err := c.ClearActivity(); err != nil {
		t.Fatalf("ClearActivity: %v", err)
	}
	if err := c.Close(); err != nil {
		t.Fatalf("Close: %v", err)
	}
	if !mock.closed {
		t.Fatal("expected underlying IPC connection to be closed")
	}

	_, bodies := readAllFrames(t, mock.written.Bytes())
	var clearFrame setActivityFrame
	if err := json.Unmarshal(bodies[2], &clearFrame); err != nil {
		t.Fatalf("unmarshal clear frame: %v", err)
	}
	if clearFrame.Args.Activity != nil {
		t.Fatalf("expected nil activity on clear, got %+v", clearFrame.Args.Activity)
	}
}

func TestClientUnconfiguredClientIDIsNoOp(t *testing.T) {
	dialed := false
	c := NewClient("YOUR_DISCORD_APPLICATION_ID")
	c.dial = func() (io.ReadWriteCloser, error) {
		dialed = true
		return nil, errors.New("should not dial")
	}

	if err := c.SetActivity(Activity{Details: "Song", State: "Editing"}); err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	if dialed {
		t.Fatal("expected unconfigured client ID to skip dialing")
	}
}

func TestClientReconnectsAfterBrokenPipe(t *testing.T) {
	first := &mockIPC{failOnWrites: 2}
	first.queueResponse(t, opFrame, map[string]any{"evt": "READY"})

	second := &mockIPC{}
	second.queueResponse(t, opFrame, map[string]any{"evt": "READY"})
	second.queueResponse(t, opFrame, map[string]any{"cmd": "SET_ACTIVITY"})

	dials := 0
	c := NewClient("123456789012345678")
	c.dial = func() (io.ReadWriteCloser, error) {
		dials++
		if dials == 1 {
			return first, nil
		}
		return second, nil
	}

	if err := c.SetActivity(Activity{Details: "Song", State: "Playing"}); err != nil {
		t.Fatalf("SetActivity: %v", err)
	}
	if dials != 2 {
		t.Fatalf("expected 2 dial attempts, got %d", dials)
	}
	if !first.closed {
		t.Fatal("expected broken first connection to be closed")
	}
}
