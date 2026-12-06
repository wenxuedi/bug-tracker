const BT = (() => {
  const DEFAULT_SETTINGS = {
    closedStatuses: ['Done', 'Closed', 'Rejected', "Won't Fix", 'Cancelled', 'Duplicate'],
    staleMinutes: 10,
  };

  const FIELDS = {
    issueNo: ['issue #', 'issue#', 'issue no', '#', 'no', 'stt'],
    inJira: ['in jira?', 'in jira'],
    jiraId: ['jira id', 'jira', 'jira key'],
    type: ['issue type', 'type'],
    priority: ['priority', 'severity'],
    status: ['status', 'trạng thái'],
    reporter: ['reporter', 'qa', 'tester', 'reported by'],
    assignee: ['assignee', 'dev', 'developer', 'assigned to'],
    retest: ['retest', 're-test'],
    screen: ['screen name', 'screen', 'module', 'feature'],
    title: ['issue title', 'title', 'summary'],
    description: ['description', 'mô tả'],
    screenshot: ['screenshot url', 'screenshot', 'evidence'],
    comment: ['comment', 'comments', 'note', 'notes'],
  };

  const BLANK = { assignee: 'Unassigned', reporter: 'No reporter', status: 'No status', priority: '—', screen: '—' };

  const STATUS_ORDER = ['new', 'open', 'to do', 'reopen', 'reopened', 'in progress', 'fixed', 'resolved',
    'ready for retest', 'ready for test', 'retest', 'testing', 'pending', 'on hold', 'done', 'closed',
    'rejected', "won't fix", 'cancelled', 'duplicate'];

  const COLORS = {
    accent: '#D43F2F', reopen: '#EBA79E', ink: '#1C1C1A', ink2: '#4A4A47',
    mid: '#8A8A86', soft: '#B5B5B0', done: '#D6D6D2', faint: '#ECECE9',
  };

  const STATUS_PALETTE = {
    open: COLORS.accent,   // red: needs work
    reopen: '#E8793A',     // orange: came back
    progress: '#2F6BD8',   // blue: being worked on
    fixed: '#7B4FD6',      // purple: dev finished
    retest: '#0E9AA7',     // teal: QA verifying
    waiting: '#D99A12',    // amber: blocked on someone
    done: '#2E9D5A',       // green: closed
    dropped: '#8A8A86',    // gray: rejected / won't fix
  };

  const STATUS_COLORS = {
    'new': STATUS_PALETTE.open, 'open': STATUS_PALETTE.open, 'to do': STATUS_PALETTE.open,
    'reopen': STATUS_PALETTE.reopen, 'reopened': STATUS_PALETTE.reopen,
    'in progress': STATUS_PALETTE.progress,
    'fixed': STATUS_PALETTE.fixed, 'resolved': STATUS_PALETTE.fixed,
    'ready for retest': STATUS_PALETTE.retest, 'ready for test': STATUS_PALETTE.retest,
    'retest': STATUS_PALETTE.retest, 'testing': STATUS_PALETTE.retest,
    'pending': STATUS_PALETTE.waiting, 'on hold': STATUS_PALETTE.waiting,
    'waiting for feedback': STATUS_PALETTE.waiting, 'blocked': STATUS_PALETTE.waiting,
    'done': STATUS_PALETTE.done, 'closed': STATUS_PALETTE.done,
    'rejected': STATUS_PALETTE.dropped, "won't fix": STATUS_PALETTE.dropped,
    'cancelled': STATUS_PALETTE.dropped, 'duplicate': STATUS_PALETTE.dropped,
  };

  function norm(s) {
    return String(s ?? '').toLowerCase().replace(/\s+/g, ' ').trim();
  }

  function statusColor(status) {
    const s = norm(status);
    if (STATUS_COLORS[s]) return STATUS_COLORS[s];
    if (/waiting|feedback|pending|hold|blocked/.test(s)) return STATUS_PALETTE.waiting;
    if (/retest|testing|verify/.test(s)) return STATUS_PALETTE.retest;
    if (/progress|doing/.test(s)) return STATUS_PALETTE.progress;
    return COLORS.mid;
  }

  function isRetest(status) {
    return /retest|ready for test|testing/.test(norm(status));
  }

  function initials(name) {
    const clean = String(name).normalize('NFD').replace(/[̀-ͯ]/g, '').trim();
    return clean.slice(0, 2).toUpperCase();
  }

  function sortStatuses(list) {
    const idx = (s) => {
      const i = STATUS_ORDER.indexOf(norm(s));
      return i === -1 ? STATUS_ORDER.length : i;
    };
    return [...list].sort((a, b) => idx(a) - idx(b) || a.localeCompare(b));
  }

  function isClosed(status, settings) {
    const closed = (settings.closedStatuses || []).map(norm);
    return closed.includes(norm(status));
  }

  async function load() {
    const d = await chrome.storage.local.get(['sources', 'settings', 'cache']);
    return {
      sources: d.sources || [],
      settings: { ...DEFAULT_SETTINGS, ...(d.settings || {}) },
      cache: d.cache || {},
    };
  }

  function save(obj) {
    return chrome.storage.local.set(obj);
  }

  function parseSheetUrl(url) {
    const m = String(url).match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/);
    if (!m) return null;
    const g = String(url).match(/[#&?]gid=(\d+)/);
    return { id: m[1], gid: g ? g[1] : '0' };
  }

  function jiraInfo(url) {
    let u;
    try { u = new URL(String(url || '').trim()); } catch { return null; }
    if (!/^https?:$/.test(u.protocol)) return null;
    const project = (u.pathname.match(/\/(?:projects|browse)\/([A-Za-z][A-Za-z0-9_]*)/) || [])[1] || '';
    const version = (u.pathname.match(/\/versions\/(\d+)/) || [])[1] || '';
    const label = project ? (version ? `${project} · ${version}` : project) : u.hostname.replace(/\.atlassian\.net$/, '');
    return { url: u.href, browse: `${u.origin}/browse/`, project, version, label };
  }

  function sheetRowUrl(src, row) {
    const p = parseSheetUrl(src.url);
    if (!p) return src.url;
    return `https://docs.google.com/spreadsheets/d/${p.id}/edit#gid=${p.gid}&range=A${row}`;
  }

  async function fetchCsv(url) {
    const p = parseSheetUrl(url);
    if (!p) throw new Error('This is not a valid Google Sheet link.');
    const exportUrl = `https://docs.google.com/spreadsheets/d/${p.id}/export?format=csv&gid=${p.gid}`;
    let res;
    try {
      res = await fetch(exportUrl, { credentials: 'include', cache: 'no-store' });
    } catch (e) {
      throw new Error('Could not reach Google Sheets: ' + e.message);
    }
    const ct = res.headers.get('content-type') || '';
    if (!res.ok || ct.includes('text/html')) {
      throw new Error(
        `No access (HTTP ${res.status}). Sign in to Chrome with a Google account that can view this sheet, ` +
        'or share it as "Anyone with the link".'
      );
    }
    return res.text();
  }

  function parseCsv(text) {
    const rows = [];
    let row = [], f = '', q = false;
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (q) {
        if (c === '"') {
          if (text[i + 1] === '"') { f += '"'; i++; } else q = false;
        } else f += c;
      } else if (c === '"') q = true;
      else if (c === ',') { row.push(f); f = ''; }
      else if (c === '\n') { row.push(f); rows.push(row); row = []; f = ''; }
      else if (c !== '\r') f += c;
    }
    if (f !== '' || row.length) { row.push(f); rows.push(row); }
    return rows;
  }

  function mapHeader(cells) {
    const map = {};
    cells.forEach((cell, i) => {
      const h = norm(cell);
      for (const [key, aliases] of Object.entries(FIELDS)) {
        if (map[key] === undefined && aliases.includes(h)) map[key] = i;
      }
    });
    return map;
  }

  function rowsToBugs(rows, src) {
    let headerIdx = -1, map = null;
    for (let i = 0; i < Math.min(rows.length, 20); i++) {
      const m = mapHeader(rows[i]);
      if (m.status !== undefined && (m.assignee !== undefined || m.title !== undefined)) {
        headerIdx = i; map = m; break;
      }
    }
    if (headerIdx === -1) {
      throw new Error('Header row not found. The sheet needs a "Status" column and an "Assignee" or "Issue Title" column.');
    }
    const bugs = [];
    for (let i = headerIdx + 1; i < rows.length; i++) {
      const r = rows[i];
      const get = (k) => (map[k] === undefined ? '' : String(r[map[k]] ?? '').trim());
      const b = { sourceId: src.id, row: i + 1 };
      for (const k of Object.keys(FIELDS)) b[k] = get(k);
      if (!b.title && !b.status && !b.jiraId && !b.description) continue;
      for (const [k, v] of Object.entries(BLANK)) b[k] = b[k] || v;
      bugs.push(b);
    }
    return bugs;
  }

  async function fetchSource(src) {
    const text = await fetchCsv(src.url);
    return rowsToBugs(parseCsv(text), src);
  }

  async function refresh(sourceIds) {
    const data = await load();
    const targets = data.sources.filter((s) => !sourceIds || sourceIds.includes(s.id));
    await Promise.all(targets.map(async (s) => {
      try {
        const bugs = await fetchSource(s);
        data.cache[s.id] = { bugs, fetchedAt: Date.now(), error: null };
      } catch (e) {
        const prev = data.cache[s.id] || {};
        data.cache[s.id] = { bugs: prev.bugs || [], fetchedAt: prev.fetchedAt || null, error: e.message, failedAt: Date.now() };
      }
    }));
    for (const id of Object.keys(data.cache)) {
      if (!data.sources.some((s) => s.id === id)) delete data.cache[id];
    }
    await save({ cache: data.cache });
    return data;
  }

  function isStale(data) {
    const limit = (data.settings.staleMinutes || 10) * 60 * 1000;
    return data.sources.some((s) => {
      const c = data.cache[s.id];
      return !c || !c.fetchedAt || Date.now() - c.fetchedAt > limit;
    });
  }

  function allBugs(data, sourceId) {
    const out = [];
    for (const s of data.sources) {
      if (sourceId && s.id !== sourceId) continue;
      const c = data.cache[s.id];
      if (c && c.bugs) out.push(...c.bugs);
    }
    return out;
  }

  function lastSync(data, sourceId) {
    const caches = data.sources
      .filter((s) => !sourceId || s.id === sourceId)
      .map((s) => data.cache[s.id])
      .filter((c) => c && c.fetchedAt);
    const healthy = caches.filter((c) => !c.error);
    const times = (healthy.length ? healthy : caches).map((c) => c.fetchedAt);
    return times.length ? Math.min(...times) : null;
  }

  function esc(s) {
    return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  function timeAgo(ts) {
    if (!ts) return 'never';
    const s = Math.round((Date.now() - ts) / 1000);
    if (s < 60) return 'just now';
    if (s < 3600) return `${Math.round(s / 60)} min ago`;
    if (s < 86400) return `${Math.round(s / 3600)} h ago`;
    const d = Math.round(s / 86400);
    return `${d} day${d > 1 ? 's' : ''} ago`;
  }

  const svg = (d, size = 14, sw = 2) =>
    `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
  const ICONS = {
    refresh: (s) => svg('<path d="M21 12a9 9 0 1 1-2.64-6.36"/><path d="M21 3v6h-6"/>', s),
    chevron: (s = 12) => svg('<path d="m6 9 6 6 6-6"/>', s),
    close: (s = 12) => svg('<path d="M18 6 6 18M6 6l12 12"/>', s, 2.2),
    plus: (s = 12) => svg('<path d="M12 5v14M5 12h14"/>', s, 2.2),
    external: (s = 16) => svg('<path d="M7 17 17 7M8 7h9v9"/>', s, 1.8),
    search: (s = 14) => svg('<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>', s),
    check: (s = 14) => svg('<path d="M20 6 9 17l-5-5"/>', s, 2.2),
    sheet: (s = 16) => svg('<rect x="4" y="3" width="16" height="18" rx="2"/><path d="M4 9h16M4 15h16M10 3v18"/>', s, 1.8),
  };

  return {
    DEFAULT_SETTINGS, COLORS, BLANK, ICONS, norm, statusColor, isRetest, initials, sortStatuses, isClosed,
    load, save, parseSheetUrl, jiraInfo, sheetRowUrl, parseCsv, rowsToBugs, fetchSource, refresh, isStale,
    allBugs, lastSync, esc, timeAgo,
  };
})();
