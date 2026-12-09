# Agent Gate

A local approval server for AI agent tool calls. When Kiro (or any configured agent) wants to write a file, run a command, or make a destructive change — it pauses and waits for your approval before proceeding.

You approve or reject from a web UI on your laptop or your phone, anywhere in the world.

---

## How it works

```
Kiro wants to run fs_write
  → PreToolUse hook fires (agent-gate.json)
  → hook script sends the request to localhost:3141
  → server queues it and sends a Pushover notification to your phone
  → you open the web UI and tap Approve or Reject
  → server responds to the hook
  → Kiro proceeds or stops
```

If the server is not running, the hook **fails open** — tool calls are allowed through. This means Agent Gate never blocks your work if you forget to start it.

---

## Folder structure

```
agent-gate/
├── server/
│   ├── index.ts        ← Bun HTTP + WebSocket server
│   ├── pushover.ts     ← Phone notification sender
│   └── config.ts       ← Your keys, tool lists, timeout
├── ui/
│   ├── index.html      ← The web dashboard
│   └── app.js          ← Real-time WebSocket client
├── hook/
│   └── agent-gate-hook.ps1  ← PowerShell script called by Kiro
├── package.json
└── README.md

.kiro/hooks/
└── agent-gate.json     ← Kiro PreToolUse hook definition (auto-created)
```

---

## Setup

### 1. Install dependencies

You need Bun. If you don't have it:

```powershell
npm install -g bun
```

Verify:
```powershell
bun --version
```

### 2. Configure the server

Open `server/config.ts` and set:

```typescript
SECRET_KEY: "your-random-secret-here",  // change this
PUSHOVER_TOKEN: "your-app-token",        // from pushover.net
PUSHOVER_USER:  "your-user-key",         // from pushover.net
```

Also update the same `SECRET_KEY` in `hook/agent-gate-hook.ps1`:
```powershell
$SECRET_KEY = "your-random-secret-here"
```

Both values must match exactly.

### 3. Set up Pushover (phone notifications)

Pushover sends push notifications to your phone. It costs a one-time $5 for the app — worth it.

1. Create an account at [pushover.net](https://pushover.net)
2. Download the Pushover app on your phone (iOS or Android)
3. Your **User Key** is on your dashboard at pushover.net
4. Create an **App Token**: go to [pushover.net/apps/build](https://pushover.net/apps/build), name it "Agent Gate", click Create
5. Paste both values into `server/config.ts`

If you skip Pushover, everything still works — you just won't get phone notifications. You'll still see requests in the web UI.

### 4. Start the server

```powershell
cd "c:\nonesi lodge\agent-gate"
bun run start
```

You should see:

```
  ┌─────────────────────────────────────┐
  │         Agent Gate is running       │
  │                                     │
  │  Local UI:  http://localhost:3141   │
  │  WebSocket: ws://localhost:3141/ws  │
  └─────────────────────────────────────┘
```

Open **http://localhost:3141** in your browser. The UI shows "Connected" in the sidebar.

### 5. The Kiro hook is already installed

The file `.kiro/hooks/agent-gate.json` was created automatically. It activates on the next Kiro session start.

It intercepts these tools before they run:
- `fs_write` — writing files
- `str_replace` — editing files
- `fs_append` — appending to files
- `delete_file` — deleting files
- `execute_pwsh` — running shell commands
- `smart_relocate` — moving files
- `semantic_rename` — renaming symbols

These are always auto-approved (never intercepted):
- `read_file`, `read_code`, `grep_search`, `file_search`, `list_directory`, `todo_list`

---

## Phone access from anywhere (off-network)

By default the UI is only accessible on your local network (`localhost:3141`). To approve from your phone when you're not at home, you need a tunnel.

### Option A — Cloudflare Tunnel (recommended, free, permanent)

1. Install cloudflared:
```powershell
winget install Cloudflare.cloudflared
```

2. Authenticate (one-time):
```powershell
cloudflared tunnel login
```

3. Create a named tunnel:
```powershell
cloudflared tunnel create agent-gate
```

4. Create a config file at `C:\Users\unako\.cloudflared\config.yml`:
```yaml
tunnel: agent-gate
credentials-file: C:\Users\unako\.cloudflared\<tunnel-id>.json

ingress:
  - hostname: agent-gate.yourdomain.com
    service: http://localhost:3141
  - service: http_status:404
```

5. Run the tunnel:
```powershell
cloudflared tunnel run agent-gate
```

Your UI is now live at `https://agent-gate.yourdomain.com` — bookmark it on your phone.

### Option B — ngrok (easier to start, free tier has random URL)

1. Download ngrok from [ngrok.com/download](https://ngrok.com/download)
2. Sign up for a free account and get your auth token
3. Authenticate:
```powershell
ngrok config add-authtoken YOUR_TOKEN
```

4. Start a tunnel:
```powershell
ngrok http 3141
```

5. ngrok gives you a URL like `https://abc123.ngrok-free.app` — open that on your phone.

**Note:** The free ngrok URL changes every time you restart it. For a permanent URL, use Cloudflare Tunnel or ngrok's paid plan.

---

## Daily use

**Start Agent Gate before starting a Kiro session:**

```powershell
cd "c:\nonesi lodge\agent-gate"
bun run start
```

Keep this terminal open. Open `http://localhost:3141` in a browser tab.

Kiro will now pause before every file write, shell command, or destructive operation and wait for your tap.

**To run in development mode (auto-restarts on file changes):**

```powershell
bun run dev
```

---

## Customising which tools require approval

Edit `server/config.ts`:

```typescript
SENSITIVE_TOOLS: [
  "fs_write",
  "execute_pwsh",
  // add or remove tools here
],

AUTO_APPROVE_TOOLS: [
  "read_file",
  "grep_search",
  // tools here are never intercepted
],
```

Then update the `matcher` regex in `.kiro/hooks/agent-gate.json` to match:

```json
"matcher": "fs_write|str_replace|execute_pwsh"
```

---

## Adding other agents (future)

The server is agent-agnostic. Any agent that can make an HTTP POST request can use it.

**Request format:**
```http
POST http://localhost:3141/approve-request
Authorization: Bearer your-secret-key
Content-Type: application/json

{
  "agent":   "my-agent-name",
  "tool":    "tool_name",
  "params":  { "key": "value" },
  "context": "optional human-readable summary"
}
```

**Response:**
```json
{ "id": "request-id", "approved": true }
```

The request blocks until a decision is made or the timeout is reached (default 2 minutes).

---

## Approval timeout

If you don't respond within 2 minutes, the request is **auto-rejected**. This prevents Kiro from hanging indefinitely if you step away.

Change the timeout in `server/config.ts`:

```typescript
APPROVAL_TIMEOUT_MS: 120_000,  // 2 minutes — increase if needed
```

---

## Troubleshooting

**"Server not running" in the hook output**
The hook fails open — Kiro continues. Start the server with `bun run start` before your session.

**UI shows "Disconnected"**
The WebSocket connection dropped. Click Refresh in the UI or reload the page.

**Pushover notifications not arriving**
Check that `PUSHOVER_TOKEN` and `PUSHOVER_USER` are both set in `server/config.ts`. Test with the Pushover API tester at pushover.net.

**Hook not firing**
Restart Kiro. The hook activates on session start. Check `.kiro/hooks/agent-gate.json` exists.

**Approval takes too long and times out**
Increase `APPROVAL_TIMEOUT_MS` in `server/config.ts`.

---

Built by Aya Core Studios · [ayacorestudios.vercel.app](https://ayacorestudios.vercel.app)
