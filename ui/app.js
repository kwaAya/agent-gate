/**
 * Agent Gate — ui/app.js
 * WebSocket client, real-time queue, approval actions, stats.
 */

const API = '';  // same origin
let ws = null;
let reconnectTimer = null;
let queue = [];
let history = [];
let timers = {};

// ── APPROVAL STREAK ────────────────────────────────────────────────────────
let approvalStreak = 0;

// ── SOUND TOGGLE ───────────────────────────────────────────────────────────
let soundsEnabled = localStorage.getItem('agentgate-sounds') !== 'false';

// ── THEME ──────────────────────────────────────────────────────────────────
let themeLight = localStorage.getItem('agentgate-theme') === 'light';

// ── TOOL CONFIG (mirrors server config — for display only) ─────────────────
const SENSITIVE_TOOLS = [
  'fs_write','str_replace','fs_append','delete_file',
  'execute_pwsh','smart_relocate','semantic_rename',
];
const AUTO_TOOLS = [
  'read_file','read_code','grep_search','file_search',
  'list_directory','todo_list',
];

const TOOL_ICONS = {
  fs_write:        '✏️',
  str_replace:     '🔄',
  fs_append:       '➕',
  delete_file:     '🗑️',
  execute_pwsh:    '⚡',
  smart_relocate:  '📦',
  semantic_rename: '🏷️',
  default:         '🔧',
};

// ── WEBSOCKET ──────────────────────────────────────────────────────────────

function connect() {
  const protocol = location.protocol === 'https:' ? 'wss:' : 'ws:';
  ws = new WebSocket(`${protocol}//${location.host}/ws`);

  ws.onopen = () => {
    setStatus('connected', 'Connected');
    clearTimeout(reconnectTimer);
  };

  ws.onclose = () => {
    setStatus('disconnected', 'Disconnected — retrying…');
    reconnectTimer = setTimeout(connect, 3000);
  };

  ws.onerror = () => {
    setStatus('disconnected', 'Connection error');
  };

  ws.onmessage = (e) => {
    const { event, data } = JSON.parse(e.data);
    switch (event) {
      case 'init':
        queue   = data.queue   ?? [];
        history = data.history ?? [];
        renderQueue();
        renderLog();
        updateStats();
        break;
      case 'new-request':
        queue.unshift(data);
        renderQueue();
        updateStats();
        showToast(`${data.agent} → ${data.tool}`, 'pending');
        playSound('ping');
        // Flash title
        document.title = `(${queue.length}) Agent Gate`;
        // Bounce badge
        const badge = document.getElementById('queue-badge');
        if (badge) {
          badge.classList.remove('bouncing');
          void badge.offsetWidth;
          badge.classList.add('bouncing');
          setTimeout(() => badge.classList.remove('bouncing'), 600);
        }
        // Startle minifig if visible
        const fig = document.getElementById('minifig-idle');
        if (fig) {
          fig.classList.remove('startled');
          void fig.offsetWidth;
          fig.classList.add('startled');
          setTimeout(() => fig.classList.remove('startled'), 500);
        }
        break;
      case 'decision':
        queue = queue.filter(r => r.id !== data.id);
        // Update history entry
        const existing = history.find(r => r.id === data.id);
        if (!existing) {
          history.unshift({ ...data, timestamp: Date.now() });
        }
        // Reset streak on timeout
        if (data.status === 'timeout') {
          approvalStreak = 0;
          updateStreak();
        }
        renderQueue();
        renderLog();
        updateStats();
        stopTimer(data.id);
        if (queue.length === 0) document.title = 'Agent Gate';
        else document.title = `(${queue.length}) Agent Gate`;
        break;
    }
  };
}

// ── STATUS ─────────────────────────────────────────────────────────────────

function setStatus(state, text) {
  const dot  = document.getElementById('status-dot');
  const span = document.getElementById('status-text');
  const ss   = document.getElementById('settings-status');
  dot.className  = `status-dot ${state}`;
  span.textContent = text;
  if (ss) ss.textContent = text;
}

// ── VIEWS ──────────────────────────────────────────────────────────────────

const VIEW_TITLES = {
  queue:    ['Pending Approvals',  'Waiting for agent requests'],
  log:      ['Approval Log',       'History of all decisions'],
  stats:    ['Statistics',         'Breakdown of agent activity'],
  settings: ['Settings',           'Server and tool configuration'],
};

function switchView(view) {
  document.querySelectorAll('.view').forEach(v => v.classList.remove('active'));
  document.querySelectorAll('.nav-btn').forEach(b => b.classList.remove('active'));
  document.getElementById(`view-${view}`).classList.add('active');
  document.querySelector(`[data-view="${view}"]`).classList.add('active');
  const [title, meta] = VIEW_TITLES[view] ?? ['', ''];
  document.getElementById('view-title').textContent = title;
  document.getElementById('view-meta').textContent  = meta;
  if (view === 'stats')    updateStats();
  if (view === 'settings') renderSettings();
}

// ── QUEUE RENDER ───────────────────────────────────────────────────────────

function renderQueue() {
  const container = document.getElementById('queue-container');
  const badge     = document.getElementById('queue-badge');

  if (queue.length === 0) {
    badge.style.display = 'none';
    container.innerHTML = `
      <div class="empty">
        <div class="minifig-wrap" id="minifig-idle">
          <svg class="minifig" width="60" height="80" viewBox="0 0 60 80" fill="none" xmlns="http://www.w3.org/2000/svg">
            <!-- Head -->
            <rect x="18" y="2" width="24" height="20" rx="4" fill="#fbbf24" stroke="#f97316" stroke-width="1.5"/>
            <!-- Eyes -->
            <circle cx="24" cy="10" r="2.5" fill="#1a0a00"/>
            <circle cx="36" cy="10" r="2.5" fill="#1a0a00"/>
            <!-- Smile -->
            <path d="M24 16 Q30 20 36 16" stroke="#1a0a00" stroke-width="1.5" stroke-linecap="round" fill="none"/>
            <!-- Neck -->
            <rect x="26" y="22" width="8" height="4" fill="#f97316"/>
            <!-- Body/Tuxedo -->
            <rect x="12" y="26" width="36" height="28" rx="4" fill="#1a0a00" stroke="#f97316" stroke-width="1.5"/>
            <!-- Shirt/Bow tie -->
            <rect x="27" y="28" width="6" height="12" rx="1" fill="#fef3e2"/>
            <path d="M25 30 L29 33 L25 36 Z" fill="#ec4899"/>
            <path d="M35 30 L31 33 L35 36 Z" fill="#ec4899"/>
            <circle cx="30" cy="33" r="2" fill="#ec4899"/>
            <!-- Arms -->
            <rect x="2" y="26" width="10" height="6" rx="3" fill="#1a0a00" stroke="#f97316" stroke-width="1"/>
            <rect x="48" y="26" width="10" height="6" rx="3" fill="#1a0a00" stroke="#f97316" stroke-width="1"/>
            <!-- Legs -->
            <rect x="14" y="54" width="12" height="22" rx="4" fill="#1a0a00" stroke="#f97316" stroke-width="1.5"/>
            <rect x="34" y="54" width="12" height="22" rx="4" fill="#1a0a00" stroke="#f97316" stroke-width="1.5"/>
            <!-- Feet -->
            <rect x="12" y="72" width="16" height="6" rx="3" fill="#f97316"/>
            <rect x="32" y="72" width="16" height="6" rx="3" fill="#f97316"/>
          </svg>
        </div>
        <h3>All clear</h3>
        <p>No pending approvals. The agent is waiting for a task.</p>
      </div>`;
    return;
  }

  badge.textContent    = queue.length;
  badge.style.display  = 'flex';
  container.innerHTML  = `<div class="request-list">${queue.map(renderRequestCard).join('')}</div>`;

  // Start timers
  queue.forEach(r => startTimer(r.id, r.timestamp));
}

function renderRequestCard(req) {
  const icon    = TOOL_ICONS[req.tool] ?? TOOL_ICONS.default;
  const elapsed = Math.floor((Date.now() - req.timestamp) / 1000);
  const params  = formatParams(req.params);

  return `
    <div class="request-card" id="card-${req.id}">
      <div class="request-header">
        <span class="request-agent-badge">${escHtml(req.agent)}</span>
        <div class="request-tool">
          <span class="tool-icon">${icon}</span>
          ${escHtml(req.tool)}
        </div>
        <span class="request-time" id="time-${req.id}">${formatRelTime(req.timestamp)}</span>
      </div>
      <div class="request-body">
        <div class="request-params">${params}</div>
        ${req.context ? `<div class="request-context has-context">${escHtml(req.context)}</div>` : ''}
        <div class="request-timer">
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>
          <span id="countdown-${req.id}">—</span>
          <div class="timer-bar-wrap">
            <div class="timer-bar" id="bar-${req.id}" style="width:100%"></div>
          </div>
        </div>
        <div class="request-actions">
          <button class="btn-approve" onclick="decide('${req.id}', true)">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>
            Approve
          </button>
          <button class="btn-reject" onclick="decide('${req.id}', false)">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
            Reject
          </button>
        </div>
        <div class="shortcut-hint">A to approve · R to reject</div>
      </div>
    </div>`;
}

// ── TIMERS ─────────────────────────────────────────────────────────────────

const TIMEOUT_MS = 120_000;

function startTimer(id, timestamp) {
  if (timers[id]) return;
  timers[id] = setInterval(() => {
    const elapsed  = Date.now() - timestamp;
    const remaining = Math.max(0, TIMEOUT_MS - elapsed);
    const pct       = (remaining / TIMEOUT_MS) * 100;
    const secs      = Math.ceil(remaining / 1000);

    const countdown = document.getElementById(`countdown-${id}`);
    const bar       = document.getElementById(`bar-${id}`);
    const timeEl    = document.getElementById(`time-${id}`);

    if (countdown) countdown.textContent = `${secs}s remaining`;
    if (bar) {
      bar.style.width = `${pct}%`;
      bar.style.background = pct > 50
        ? 'linear-gradient(90deg, var(--gold), var(--accent))'
        : pct > 20
          ? 'var(--accent)'
          : 'var(--red)';
    }
    if (timeEl) timeEl.textContent = formatRelTime(timestamp);
    if (remaining === 0) stopTimer(id);
  }, 1000);
}

function stopTimer(id) {
  if (timers[id]) { clearInterval(timers[id]); delete timers[id]; }
}

// ── SOUND EFFECTS ──────────────────────────────────────────────────────────

function playSound(type) {
  if (!soundsEnabled) return;
  const ctx = new (window.AudioContext || window.webkitAudioContext)();
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.connect(gain);
  gain.connect(ctx.destination);
  if (type === 'approve') { osc.frequency.value = 880; gain.gain.setValueAtTime(0.3, ctx.currentTime); gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.1); osc.start(); osc.stop(ctx.currentTime + 0.1); }
  else if (type === 'reject') { osc.type = 'sine'; osc.frequency.value = 220; gain.gain.setValueAtTime(0.3, ctx.currentTime); gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.15); osc.start(); osc.stop(ctx.currentTime + 0.15); }
  else if (type === 'ping') { osc.frequency.value = 660; gain.gain.setValueAtTime(0.2, ctx.currentTime); gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.08); osc.start(); osc.stop(ctx.currentTime + 0.08); }
}

function toggleSounds() {
  soundsEnabled = !soundsEnabled;
  localStorage.setItem('agentgate-sounds', soundsEnabled);
  document.getElementById('sounds-btn').textContent = soundsEnabled ? '🔊' : '🔇';
}

// ── CONFETTI ───────────────────────────────────────────────────────────────

function fireConfetti(x, y) {
  const canvas = document.createElement('canvas');
  canvas.style.cssText = 'position:fixed;top:0;left:0;width:100vw;height:100vh;pointer-events:none;z-index:9999';
  canvas.width = window.innerWidth;
  canvas.height = window.innerHeight;
  document.body.appendChild(canvas);
  const ctx = canvas.getContext('2d');
  const colors = ['#f97316','#fbbf24','#ec4899','#22c55e','#fff'];
  const particles = Array.from({length: 40}, () => ({
    x, y,
    vx: (Math.random() - 0.5) * 10,
    vy: -(Math.random() * 12 + 4),
    color: colors[Math.floor(Math.random() * colors.length)],
    size: Math.random() * 6 + 3,
    alpha: 1,
    rot: Math.random() * Math.PI * 2,
    rotSpeed: (Math.random() - 0.5) * 0.2,
  }));
  const start = performance.now();
  function draw(now) {
    const elapsed = now - start;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    particles.forEach(p => {
      p.vy += 0.4;
      p.x += p.vx;
      p.y += p.vy;
      p.rot += p.rotSpeed;
      p.alpha = Math.max(0, 1 - elapsed / 1500);
      ctx.save();
      ctx.globalAlpha = p.alpha;
      ctx.fillStyle = p.color;
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot);
      ctx.fillRect(-p.size / 2, -p.size / 2, p.size, p.size);
      ctx.restore();
    });
    if (elapsed < 1500) requestAnimationFrame(draw);
    else canvas.remove();
  }
  requestAnimationFrame(draw);
}

// ── STREAK ─────────────────────────────────────────────────────────────────

function updateStreak() {
  let pill = document.getElementById('streak-pill');
  if (approvalStreak >= 3) {
    if (!pill) {
      pill = document.createElement('div');
      pill.id = 'streak-pill';
      pill.className = 'streak-pill';
      const topbarActions = document.querySelector('.topbar-actions');
      topbarActions.insertBefore(pill, topbarActions.firstChild);
    }
    pill.textContent = `🔥 ${approvalStreak} streak`;
    pill.classList.remove('streak-bounce');
    void pill.offsetWidth;
    pill.classList.add('streak-bounce');
  } else {
    if (pill) pill.remove();
  }
  // On-fire class for approve buttons
  document.querySelectorAll('.btn-approve').forEach(btn => {
    if (approvalStreak >= 10) btn.classList.add('on-fire');
    else btn.classList.remove('on-fire');
  });
}

// ── DECISIONS ─────────────────────────────────────────────────────────────

async function decide(id, approved) {
  const card = document.getElementById(`card-${id}`);
  if (card) {
    card.style.opacity  = '0.5';
    card.style.pointerEvents = 'none';
  }

  if (approved) {
    playSound('approve');
    approvalStreak++;
    updateStreak();
    // Confetti burst
    const btn = document.querySelector(`#card-${id} .btn-approve`);
    if (btn) {
      const r = btn.getBoundingClientRect();
      fireConfetti(r.left + r.width / 2, r.top);
    }
  } else {
    playSound('reject');
    approvalStreak = 0;
    updateStreak();
    // Screen shake
    const main = document.querySelector('.main');
    if (main) {
      main.classList.add('shaking');
      setTimeout(() => main.classList.remove('shaking'), 400);
    }
  }

  try {
    const res = await fetch(`${API}/decision/${id}`, {
      method:  'POST',
      headers: { 'Content-Type': 'application/json' },
      body:    JSON.stringify({ approved }),
    });
    if (!res.ok) throw new Error('Server error');
    showToast(approved ? 'Approved ✓' : 'Rejected ✗', approved ? 'success' : 'error');
  } catch (err) {
    showToast('Failed to submit decision', 'error');
    if (card) { card.style.opacity = '1'; card.style.pointerEvents = 'auto'; }
  }
}

// ── LOG RENDER ────────────────────────────────────────────────────────────

function renderLog() {
  const container = document.getElementById('log-container');
  if (history.length === 0) {
    container.innerHTML = `
      <div class="empty">
        <div class="empty-icon">
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/></svg>
        </div>
        <h3>No history yet</h3>
        <p>Approved and rejected requests will appear here.</p>
      </div>`;
    return;
  }

  container.innerHTML = `
    <div class="log-list">
      ${history.map(r => `
        <div class="log-item">
          <div class="log-status ${r.status}"></div>
          <div>
            <div class="log-tool">${escHtml(r.tool)}</div>
            <div class="log-agent">${escHtml(r.agent)}</div>
          </div>
          <span class="log-badge ${r.status}">${r.status}</span>
          <div class="log-time">${formatAbsTime(r.decided_at ?? r.timestamp)}</div>
        </div>`).join('')}
    </div>`;
}

function clearLog() {
  history = [];
  renderLog();
  updateStats();
}

// ── STATS ─────────────────────────────────────────────────────────────────

function updateStats() {
  const all      = [...queue, ...history];
  const approved = history.filter(r => r.status === 'approved').length;
  const rejected = history.filter(r => r.status === 'rejected').length;
  const timeout  = history.filter(r => r.status === 'timeout').length;
  const total    = history.length;
  const rate     = total > 0 ? Math.round((approved / total) * 100) : null;

  setText('s-total',    total);
  setText('s-approved', approved);
  setText('s-rejected', rejected);
  setText('s-timeout',  timeout);
  setText('s-pending',  queue.length);
  setText('s-rate',     rate !== null ? `${rate}%` : '—');

  // Tool breakdown
  const counts = {};
  all.forEach(r => { counts[r.tool] = (counts[r.tool] ?? 0) + 1; });
  const sorted = Object.entries(counts).sort((a, b) => b[1] - a[1]).slice(0, 8);
  const max    = sorted[0]?.[1] ?? 1;

  const breakdown = document.getElementById('tool-breakdown');
  if (breakdown) {
    breakdown.innerHTML = sorted.map(([tool, count]) => `
      <div style="display:flex;align-items:center;gap:10px;font-size:12px">
        <span style="font-family:var(--mono);color:var(--ink);width:160px;flex-shrink:0">${escHtml(tool)}</span>
        <div style="flex:1;height:6px;background:var(--surface-3);border-radius:3px;overflow:hidden">
          <div style="height:100%;width:${(count/max)*100}%;background:var(--accent);border-radius:3px"></div>
        </div>
        <span style="color:var(--muted);width:24px;text-align:right">${count}</span>
      </div>`).join('');
  }

  renderHeatmap();
}

// ── HEATMAP ────────────────────────────────────────────────────────────────

function renderHeatmap() {
  const container = document.getElementById('heatmap-container');
  if (!container) return;
  const days = ['Mon','Tue','Wed','Thu','Fri','Sat','Sun'];
  const slots = ['12am','4am','8am','12pm','4pm','8pm'];
  // Build 7x6 grid indexed [dayIndex][slotIndex]
  const grid = Array.from({length:7}, () => Array(6).fill(0));
  const now = Date.now();
  const weekAgo = now - 7 * 24 * 60 * 60 * 1000;
  history.forEach(r => {
    const ts = r.timestamp ?? r.decided_at;
    if (!ts || ts < weekAgo) return;
    const d = new Date(ts);
    let day = d.getDay(); // 0=Sun
    day = day === 0 ? 6 : day - 1; // convert to Mon=0
    const slot = Math.floor(d.getHours() / 4);
    grid[day][slot]++;
  });
  const cellColor = (count) => {
    if (count === 0) return 'var(--surface-3)';
    if (count === 1) return 'rgba(249,115,22,0.3)';
    if (count <= 3) return 'rgba(249,115,22,0.6)';
    return 'var(--accent)';
  };
  container.innerHTML = `
    <div style="display:grid;grid-template-columns:40px repeat(7,1fr);gap:4px;font-size:11px;color:var(--muted)">
      <div></div>
      ${days.map(d => `<div style="text-align:center;padding-bottom:4px;font-weight:600">${d}</div>`).join('')}
      ${slots.map((slot, si) => `
        <div style="display:flex;align-items:center;justify-content:flex-end;padding-right:6px">${slot}</div>
        ${days.map((_, di) => `<div style="height:28px;border-radius:4px;background:${cellColor(grid[di][si])};transition:background .3s" title="${grid[di][si]} requests"></div>`).join('')}
      `).join('')}
    </div>`;
}

// ── THEME ──────────────────────────────────────────────────────────────────

function applyTheme() {
  document.body.classList.toggle('light', themeLight);
  const btn = document.getElementById('theme-btn');
  if (btn) btn.textContent = themeLight ? '☀️' : '🌙';
}

function toggleTheme() {
  themeLight = !themeLight;
  localStorage.setItem('agentgate-theme', themeLight ? 'light' : 'dark');
  applyTheme();
}

// ── KEYBOARD SHORTCUTS ─────────────────────────────────────────────────────

document.addEventListener('keydown', (e) => {
  // Don't fire when typing in an input
  if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return;
  if (e.key === 'a' || e.key === 'A') {
    if (queue.length > 0) decide(queue[0].id, true);
  } else if (e.key === 'r' || e.key === 'R') {
    if (queue.length > 0) decide(queue[0].id, false);
  } else if (e.key === 'Escape') {
    if (document.activeElement) document.activeElement.blur();
  }
});

// ── SETTINGS RENDER ───────────────────────────────────────────────────────

function renderSettings() {
  const st = document.getElementById('sensitive-tags');
  const at = document.getElementById('auto-tags');
  if (st) st.innerHTML = SENSITIVE_TOOLS.map(t => `<span class="tool-tag">${t}</span>`).join('');
  if (at) at.innerHTML = AUTO_TOOLS.map(t => `<span class="tool-tag">${t}</span>`).join('');
}

// ── TOAST ─────────────────────────────────────────────────────────────────

function showToast(message, type = 'info') {
  const stack = document.getElementById('toast-stack');
  const toast = document.createElement('div');
  toast.className = `toast ${type === 'success' ? 'success' : type === 'error' ? 'error' : ''}`;
  toast.innerHTML = `<div class="toast-dot"></div>${escHtml(message)}`;
  stack.appendChild(toast);
  setTimeout(() => { toast.style.opacity = '0'; toast.style.transition = 'opacity .3s'; setTimeout(() => toast.remove(), 300); }, 3000);
}

// ── FORMAT HELPERS ────────────────────────────────────────────────────────

function formatParams(params) {
  if (!params || typeof params !== 'object') return String(params);
  return Object.entries(params).map(([k, v]) => {
    const val = typeof v === 'string' ? v : JSON.stringify(v);
    const isLong = val.length > 60;
    const display = isLong ? val.slice(0, 120) + '…' : val;
    return `<span class="param-key">${escHtml(k)}</span>: <span class="param-val${isLong ? ' long' : ''}">${escHtml(display)}</span>`;
  }).join('\n');
}

function formatRelTime(ts) {
  const s = Math.floor((Date.now() - ts) / 1000);
  if (s < 60)  return `${s}s ago`;
  if (s < 3600) return `${Math.floor(s/60)}m ago`;
  return `${Math.floor(s/3600)}h ago`;
}

function formatAbsTime(ts) {
  if (!ts) return '—';
  return new Date(ts).toLocaleTimeString('en-ZA', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

function escHtml(str) {
  return String(str ?? '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
}

function setText(id, val) {
  const el = document.getElementById(id);
  if (el) el.textContent = val;
}

// ── REFRESH ───────────────────────────────────────────────────────────────

async function refreshAll() {
  try {
    const [qRes, lRes] = await Promise.all([
      fetch(`${API}/queue`).then(r => r.json()),
      fetch(`${API}/log?limit=100`).then(r => r.json()),
    ]);
    queue   = qRes;
    history = lRes;
    renderQueue();
    renderLog();
    updateStats();
    showToast('Refreshed', 'success');
  } catch {
    showToast('Refresh failed — is the server running?', 'error');
  }
}

// ── INIT ──────────────────────────────────────────────────────────────────

connect();
renderSettings();
applyTheme();
document.getElementById('sounds-btn').textContent = soundsEnabled ? '🔊' : '🔇';
