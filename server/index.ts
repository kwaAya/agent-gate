/**
 * Agent Gate — server/index.ts
 * The core approval server.
 *
 * Endpoints:
 *   POST /approve-request   — agent submits a tool call for approval
 *   POST /decision/:id      — UI submits approve/reject decision
 *   GET  /queue             — UI fetches pending approvals
 *   GET  /log               — UI fetches approval history
 *   GET  /ws                — WebSocket for real-time UI updates
 *   GET  /                  — serves the web UI
 */

import { CONFIG } from "./config.ts";
import { sendPushNotification } from "./pushover.ts";
import { readFileSync, writeFileSync, existsSync } from "fs";
import { join } from "path";

// ── Types ──────────────────────────────────────────────────────────────────

interface ApprovalRequest {
  id:          string;
  agent:       string;
  tool:        string;
  params:      Record<string, unknown>;
  context:     string;
  timestamp:   number;
  status:      "pending" | "approved" | "rejected" | "timeout";
  decided_at?: number;
  decided_by?: "user" | "timeout" | "auto";
}

// ── State ──────────────────────────────────────────────────────────────────

const HISTORY_FILE = join(import.meta.dir, "../history.json");

function loadHistory(): ApprovalRequest[] {
  try {
    if (existsSync(HISTORY_FILE)) {
      const data = readFileSync(HISTORY_FILE, "utf-8");
      return JSON.parse(data);
    }
  } catch {}
  return [];
}

function saveHistory() {
  try {
    writeFileSync(HISTORY_FILE, JSON.stringify(history.slice(0, 500), null, 2));
  } catch (err) {
    console.error("[Gate] Failed to save history:", err);
  }
}

const queue   = new Map<string, ApprovalRequest>();
const history: ApprovalRequest[] = loadHistory();
const waiters = new Map<string, (approved: boolean) => void>();
const wsClients = new Set<WebSocket>();

// ── Helpers ────────────────────────────────────────────────────────────────

function generateId(): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function broadcast(event: string, data: unknown) {
  const msg = JSON.stringify({ event, data });
  for (const ws of wsClients) {
    try { ws.send(msg); } catch {}
  }
}

function requireAuth(req: Request): boolean {
  const auth = req.headers.get("Authorization");
  return auth === `Bearer ${CONFIG.SECRET_KEY}`;
}

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json", "Access-Control-Allow-Origin": "*" },
  });
}

function resolveApproval(id: string, approved: boolean, by: "user" | "timeout") {
  const req = queue.get(id);
  if (!req) return;

  req.status     = approved ? "approved" : "rejected";
  req.decided_at = Date.now();
  req.decided_by = by;

  queue.delete(id);
  history.unshift(req);
  if (history.length > 200) history.pop();
  saveHistory();

  broadcast("decision", { id, approved, status: req.status });

  const waiter = waiters.get(id);
  if (waiter) { waiter(approved); waiters.delete(id); }
}

// ── Approval timeout ───────────────────────────────────────────────────────

function scheduleTimeout(id: string) {
  setTimeout(() => {
    if (queue.has(id)) {
      console.log(`[Gate] Request ${id} timed out`);
      resolveApproval(id, false, "timeout");
    }
  }, CONFIG.APPROVAL_TIMEOUT_MS);
}

// ── Request handler ────────────────────────────────────────────────────────

const server = Bun.serve({
  port: CONFIG.PORT,

  fetch(req, server) {
    const url = new URL(req.url);

    // ── WebSocket upgrade ──
    if (url.pathname === "/ws") {
      const success = server.upgrade(req);
      return success ? undefined : new Response("WebSocket upgrade failed", { status: 500 });
    }

    // ── CORS preflight ──
    if (req.method === "OPTIONS") {
      return new Response(null, {
        headers: {
          "Access-Control-Allow-Origin":  "*",
          "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
          "Access-Control-Allow-Headers": "Content-Type, Authorization",
        },
      });
    }

    // ── Serve UI ──
    if (req.method === "GET" && url.pathname === "/") {
      try {
        const html = readFileSync(join(import.meta.dir, "../ui/index.html"), "utf-8");
        return new Response(html, { headers: { "Content-Type": "text/html" } });
      } catch {
        return new Response("UI not found", { status: 404 });
      }
    }

    // ── Static UI assets ──
    if (req.method === "GET" && url.pathname === "/app.js") {
      try {
        const js = readFileSync(join(import.meta.dir, "../ui/app.js"), "utf-8");
        return new Response(js, { headers: { "Content-Type": "application/javascript" } });
      } catch {
        return new Response("Not found", { status: 404 });
      }
    }

    // ── Static files (fonts, images, etc.) ──
    if (req.method === "GET" && !url.pathname.startsWith("/api") && !url.pathname.startsWith("/approve") && !url.pathname.startsWith("/decision") && !url.pathname.startsWith("/queue") && !url.pathname.startsWith("/log") && !url.pathname.startsWith("/status") && !url.pathname.startsWith("/ws")) {
      try {
        const filePath = join(import.meta.dir, "../ui", url.pathname);
        const ext = url.pathname.split(".").pop()?.toLowerCase() ?? "";
        const mimeTypes: Record<string, string> = {
          "js":    "application/javascript",
          "css":   "text/css",
          "otf":   "font/otf",
          "ttf":   "font/ttf",
          "woff":  "font/woff",
          "woff2": "font/woff2",
          "png":   "image/png",
          "jpg":   "image/jpeg",
          "svg":   "image/svg+xml",
          "ico":   "image/x-icon",
        };
        const mime = mimeTypes[ext] ?? "application/octet-stream";
        const file = readFileSync(filePath);
        return new Response(file, { headers: { "Content-Type": mime, "Cache-Control": "public, max-age=86400" } });
      } catch {
        return new Response("Not found", { status: 404 });
      }
    }

    // ── GET /queue — pending approvals ──
    if (req.method === "GET" && url.pathname === "/queue") {
      return json(Array.from(queue.values()).sort((a, b) => a.timestamp - b.timestamp));
    }

    // ── GET /log — history ──
    if (req.method === "GET" && url.pathname === "/log") {
      const limit = parseInt(url.searchParams.get("limit") ?? "50");
      return json(history.slice(0, limit));
    }

    // ── GET /status ──
    if (req.method === "GET" && url.pathname === "/status") {
      return json({ ok: true, pending: queue.size, history: history.length, port: CONFIG.PORT });
    }

    // ── POST /approve-request — agent submits for approval ──
    if (req.method === "POST" && url.pathname === "/approve-request") {
      if (!requireAuth(req)) return json({ error: "Unauthorized" }, 401);

      return req.json().then(async (body: {
        agent:   string;
        tool:    string;
        params:  Record<string, unknown>;
        context?: string;
      }) => {
        const { agent, tool, params, context = "" } = body;

        // Auto-approve check
        if (CONFIG.AUTO_APPROVE_TOOLS.includes(tool)) {
          return json({ id: "auto", approved: true, reason: "auto-approved" });
        }

        const id = generateId();
        const request: ApprovalRequest = {
          id,
          agent,
          tool,
          params,
          context,
          timestamp: Date.now(),
          status:    "pending",
        };

        queue.set(id, request);
        scheduleTimeout(id);
        broadcast("new-request", request);

        // Send push notification
        const agentName = CONFIG.AGENT_NAMES[agent] ?? agent;
        const paramSummary = summariseParams(tool, params);
        await sendPushNotification({
          title:     `${agentName} wants to ${tool}`,
          message:   paramSummary,
          priority:  1,
          url:       `http://localhost:${CONFIG.PORT}`,
          url_title: "Open Agent Gate",
        });

        console.log(`[Gate] New request: ${id} — ${agent} → ${tool}`);

        // Wait for decision
        const approved = await new Promise<boolean>((resolve) => {
          waiters.set(id, resolve);
        });

        return json({ id, approved });
      });
    }

    // ── POST /decision/:id — UI submits decision ──
    if (req.method === "POST" && url.pathname.startsWith("/decision/")) {
      const id = url.pathname.split("/decision/")[1];
      return req.json().then((body: { approved: boolean }) => {
        if (!queue.has(id)) return json({ error: "Request not found or already decided" }, 404);
        resolveApproval(id, body.approved, "user");
        console.log(`[Gate] Decision: ${id} → ${body.approved ? "APPROVED" : "REJECTED"}`);
        return json({ ok: true, id, approved: body.approved });
      });
    }

    return new Response("Not found", { status: 404 });
  },

  websocket: {
    open(ws) {
      wsClients.add(ws as unknown as WebSocket);
      console.log(`[Gate] WebSocket connected (${wsClients.size} total)`);
      // Send current queue on connect
      (ws as unknown as WebSocket).send(JSON.stringify({
        event: "init",
        data:  { queue: Array.from(queue.values()), history: history.slice(0, 20) },
      }));
    },
    close(ws) {
      wsClients.delete(ws as unknown as WebSocket);
    },
    message() {},
  },
});

// ── Param summariser ───────────────────────────────────────────────────────

function summariseParams(tool: string, params: Record<string, unknown>): string {
  switch (tool) {
    case "fs_write":
    case "str_replace":
    case "fs_append":
      return `File: ${params.path ?? params.targetFile ?? "unknown"}`;
    case "delete_file":
      return `Delete: ${params.targetFile ?? "unknown"}`;
    case "execute_pwsh":
      return `Command: ${String(params.command ?? "").slice(0, 80)}`;
    case "smart_relocate":
      return `Move: ${params.sourcePath} → ${params.destinationPath}`;
    default:
      return Object.entries(params)
        .slice(0, 3)
        .map(([k, v]) => `${k}: ${String(v).slice(0, 40)}`)
        .join(", ");
  }
}

console.log(`
  ┌─────────────────────────────────────┐
  │         Agent Gate is running       │
  │                                     │
  │  Local UI:  http://localhost:${CONFIG.PORT}  │
  │  WebSocket: ws://localhost:${CONFIG.PORT}/ws │
  └─────────────────────────────────────┘
`);
