package discordrpc

import (
	"bytes"
	"encoding/binary"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"os"
	"strconv"
	"sync"
	"sync/atomic"
)

const (
	opHandshake uint32 = 0
	opFrame     uint32 = 1
	opClose     uint32 = 2

	maxFrameBytes = 1 << 20
)

type handshakePayload struct {
	Version  int    `json:"v"`
	ClientID string `json:"client_id"`
}

type rpcTimestamps struct {
	Start int64 `json:"start,omitempty"`
	End   int64 `json:"end,omitempty"`
}

type rpcAssets struct {
	LargeImage string `json:"large_image,omitempty"`
	LargeText  string `json:"large_text,omitempty"`
	SmallImage string `json:"small_image,omitempty"`
	SmallText  string `json:"small_text,omitempty"`
}

type rpcActivity struct {
	Type       int            `json:"type,omitempty"`
	Details    string         `json:"details,omitempty"`
	State      string         `json:"state,omitempty"`
	Timestamps *rpcTimestamps `json:"timestamps,omitempty"`
	Assets     *rpcAssets     `json:"assets,omitempty"`
}

type setActivityArgs struct {
	PID      int          `json:"pid"`
	Activity *rpcActivity `json:"activity"`
}

type setActivityFrame struct {
	Cmd   string          `json:"cmd"`
	Args  setActivityArgs `json:"args"`
	Nonce string          `json:"nonce"`
}

// Client manages a single local IPC connection to the Discord desktop client.
// All exported methods are safe for concurrent use.
type Client struct {
	clientID string
	pid      int
	dial     func() (io.ReadWriteCloser, error)
	probe    func() bool

	mu               sync.Mutex
	conn             io.ReadWriteCloser
	hasLastActivity  bool
	lastActivity     Activity
	warnedUnconfig   bool
	nonceCounter     atomic.Uint64
}

// NewClient constructs a Client for the given Discord Application ID.
func NewClient(clientID string) *Client {
	return &Client{
		clientID: clientID,
		pid:      os.Getpid(),
		dial:     dialIPC,
		probe:    probeIPC,
	}
}

// IsDiscordRunning reports whether a local Discord IPC socket or named pipe is present.
func (c *Client) IsDiscordRunning() bool {
	return c.probe()
}

// SetActivity sends an activity update to Discord, deduplicating identical consecutive updates.
// If Discord is not running or ClientID is unconfigured, it returns nil without disrupting the app.
func (c *Client) SetActivity(act Activity) error {
	c.mu.Lock()
	defer c.mu.Unlock()

	if !IsConfiguredClientID(c.clientID) {
		if !c.warnedUnconfig {
			c.warnedUnconfig = true
			slog.Debug("discord rpc skipped: client ID not configured")
		}
		return nil
	}

	if c.conn != nil && c.hasLastActivity && c.lastActivity == act {
		return nil
	}

	rpcAct := toRPCActivity(act)
	if err := c.sendActivityLocked(rpcAct); err != nil {
		slog.Warn("discord rpc update failed", "err", err)
		return nil
	}

	c.lastActivity = act
	c.hasLastActivity = true
	return nil
}

// ClearActivity removes the current Rich Presence from Discord.
func (c *Client) ClearActivity() error {
	c.mu.Lock()
	defer c.mu.Unlock()

	c.hasLastActivity = false
	if c.conn == nil {
		return nil
	}
	if err := c.sendActivityLocked(nil); err != nil {
		slog.Debug("discord rpc clear failed", "err", err)
		c.closeLocked()
	}
	return nil
}

// Close clears any active presence and closes the underlying IPC socket.
func (c *Client) Close() error {
	c.mu.Lock()
	defer c.mu.Unlock()

	c.hasLastActivity = false
	if c.conn == nil {
		return nil
	}
	_ = c.writeFrameLocked(opFrame, c.buildSetActivityFrame(nil))
	_ = c.writeFrameLocked(opClose, map[string]any{})
	c.closeLocked()
	return nil
}

func (c *Client) sendActivityLocked(act *rpcActivity) error {
	frame := c.buildSetActivityFrame(act)
	for attempt := 0; attempt < 2; attempt++ {
		if err := c.ensureConnectedLocked(); err != nil {
			return err
		}
		if err := c.writeFrameLocked(opFrame, frame); err != nil {
			c.closeLocked()
			continue
		}
		if _, body, err := readFrame(c.conn); err != nil {
			c.closeLocked()
			continue
		} else if err := checkRPCError(body); err != nil {
			return err
		}
		return nil
	}
	return errors.New("discord ipc write failed after reconnect")
}

func (c *Client) ensureConnectedLocked() error {
	if c.conn != nil {
		return nil
	}
	conn, err := c.dial()
	if err != nil {
		return err
	}
	c.conn = conn
	if err := c.writeFrameLocked(opHandshake, handshakePayload{Version: 1, ClientID: c.clientID}); err != nil {
		c.closeLocked()
		return fmt.Errorf("handshake write: %w", err)
	}
	op, _, err := readFrame(c.conn)
	if err != nil {
		c.closeLocked()
		return fmt.Errorf("handshake read: %w", err)
	}
	if op == opClose {
		c.closeLocked()
		return errors.New("discord closed connection during handshake")
	}
	slog.Info("discord rpc connected")
	return nil
}

func (c *Client) closeLocked() {
	if c.conn != nil {
		_ = c.conn.Close()
		c.conn = nil
	}
	c.hasLastActivity = false
}

func (c *Client) buildSetActivityFrame(act *rpcActivity) setActivityFrame {
	nonce := strconv.FormatUint(c.nonceCounter.Add(1), 10)
	return setActivityFrame{
		Cmd: "SET_ACTIVITY",
		Args: setActivityArgs{
			PID:      c.pid,
			Activity: act,
		},
		Nonce: nonce,
	}
}

func (c *Client) writeFrameLocked(opcode uint32, payload any) error {
	return writeFrame(c.conn, opcode, payload)
}

func toRPCActivity(act Activity) *rpcActivity {
	out := &rpcActivity{
		Type:    act.Type,
		Details: act.Details,
		State:   act.State,
	}
	if act.StartTime > 0 || act.EndTime > 0 {
		out.Timestamps = &rpcTimestamps{
			Start: act.StartTime,
			End:   act.EndTime,
		}
	}
	if act.LargeImage != "" || act.LargeText != "" || act.SmallImage != "" || act.SmallText != "" {
		out.Assets = &rpcAssets{
			LargeImage: act.LargeImage,
			LargeText:  act.LargeText,
			SmallImage: act.SmallImage,
			SmallText:  act.SmallText,
		}
	}
	return out
}

func writeFrame(w io.Writer, opcode uint32, payload any) error {
	body, err := json.Marshal(payload)
	if err != nil {
		return err
	}
	var buf bytes.Buffer
	buf.Grow(8 + len(body))
	if err := binary.Write(&buf, binary.LittleEndian, opcode); err != nil {
		return err
	}
	if err := binary.Write(&buf, binary.LittleEndian, uint32(len(body))); err != nil {
		return err
	}
	if _, err := buf.Write(body); err != nil {
		return err
	}
	_, err = w.Write(buf.Bytes())
	return err
}

func checkRPCError(body []byte) error {
	var resp struct {
		Evt  string `json:"evt"`
		Data struct {
			Code    int    `json:"code"`
			Message string `json:"message"`
		} `json:"data"`
	}
	if err := json.Unmarshal(body, &resp); err != nil {
		return nil
	}
	if resp.Evt == "ERROR" {
		return fmt.Errorf("discord rpc error %d: %s", resp.Data.Code, resp.Data.Message)
	}
	return nil
}

func readFrame(r io.Reader) (uint32, []byte, error) {
	var header [8]byte
	if _, err := io.ReadFull(r, header[:]); err != nil {
		return 0, nil, err
	}
	opcode := binary.LittleEndian.Uint32(header[0:4])
	length := binary.LittleEndian.Uint32(header[4:8])
	if length > maxFrameBytes {
		return 0, nil, fmt.Errorf("discord ipc frame too large: %d", length)
	}
	body := make([]byte, length)
	if _, err := io.ReadFull(r, body); err != nil {
		return 0, nil, err
	}
	return opcode, body, nil
}
