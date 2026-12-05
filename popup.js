const $ = (s) => document.querySelector(s);
const esc = BT.esc;
const I = BT.ICONS;
const MAX_ROWS = 6;

const state = {
  data: null,
  sel: '',
  group: 'assignee',
  menuOpen: false,
  loading: false,
};

const closed = (b) => BT.isClosed(b.status, state.data.settings);
const openCount = (sourceId) => BT.allBugs(state.data, sourceId).filter((b) => !closed(b)).length;

async function openDashboard(query = '', hash = '#overview') {
  const base = chrome.runtime.getURL('dashboard.html');
  const url = base + query + hash;
  const ctxs = chrome.runtime.getContexts
    ? await chrome.runtime.getContexts({ contextTypes: ['TAB'] }).catch(() => [])
    : [];
  const ctx = ctxs.find((c) => c.tabId >= 0 && c.documentUrl?.startsWith(base));
  if (ctx) {
    await chrome.tabs.update(ctx.tabId, { active: true, url });
    if (ctx.windowId >= 0) await chrome.windows.update(ctx.windowId, { focused: true });
  } else {
    await chrome.tabs.create({ url });
  }
  window.close();
}

function savePrefs() {
  chrome.storage.local.set({ popupSource: state.sel, popupGroup: state.group });
}

function renderHeader() {
  const btn = $('#btnSync');
  btn.disabled = state.loading || !state.data.sources.length;
  $('#syncText').textContent = state.loading ? 'Syncing…'
    : state.data.sources.length ? BT.timeAgo(BT.lastSync(state.data, state.sel)) : '';
  $('#syncIcon').innerHTML = I.refresh(14);
  btn.classList.toggle('spin', state.loading);
  btn.hidden = !state.data.sources.length;
}

function render() {
  renderHeader();
  const app = $('#app');
  const { sources } = state.data;

  if (!sources.length) {
    app.innerHTML = `<div class="p-empty">
      <p>Connect a Google Sheet to see open bugs by developer and tester.</p>
      <button class="btn btn-primary" data-act="add">${I.plus()}Add a Google Sheet</button></div>`;
    return;
  }

  const src = sources.find((s) => s.id === state.sel);
  const bugs = BT.allBugs(state.data, state.sel);
  const openBugs = bugs.filter((b) => !closed(b));
  const doneN = bugs.length - openBugs.length;
  const err = src ? state.data.cache[src.id]?.error : sources.some((s) => state.data.cache[s.id]?.error);

  app.innerHTML = `
    ${pickerHtml(src)}
    ${err ? `<div class="p-alert">${src ? 'No access to this sheet.' : 'Some sheets could not be synced.'} Showing data from the last sync. <a href="#" data-act="manage" style="text-decoration:underline">Fix</a></div>` : ''}
    <div class="p-hero">
      <div style="display:flex;flex-direction:column;gap:4px">
        <span class="lbl">Open bugs</span><span class="big">${openBugs.length}</span>
      </div>
      <div class="side">
        <span class="mono">${doneN} closed · ${bugs.length} total</span>
        <div class="track"><span style="width:${bugs.length ? Math.round((doneN / bugs.length) * 100) : 0}%"></span></div>
      </div>
    </div>
    ${statusHtml(bugs, openBugs)}
    ${groupHtml(openBugs)}
    <div class="p-footer"><button class="btn btn-primary btn-lg" data-act="dashboard">Open dashboard ${I.external(14)}</button></div>
  `;
}

function pickerHtml(src) {
  const { sources, cache } = state.data;
  const label = src ? src.name : 'All sheets';
  const items = state.menuOpen ? `
    <div class="p-menu" role="listbox">
      ${sources.length > 1 ? `
        <button class="p-item${!state.sel ? ' selected' : ''}" data-pick="">
          <span class="chk">${!state.sel ? I.check(16) : ''}</span>
          <span class="txt"><span class="name">All sheets</span><span class="sub">${sources.length} sheets combined</span></span>
          <span class="cnt">${openCount('')} open</span></button>
        <div class="p-sep"></div>` : ''}
      ${sources.map((s) => {
        const c = cache[s.id];
        const sel = state.sel === s.id;
        const sub = !c ? '<span class="sub">Not synced yet</span>'
          : c.error ? `<span class="sub err">No access${c.fetchedAt ? ` · last sync ${BT.timeAgo(c.fetchedAt)}` : ''}</span>`
            : `<span class="sub">Synced ${BT.timeAgo(c.fetchedAt)}</span>`;
        const cnt = c && !c.error ? `<span class="cnt">${openCount(s.id)} open</span>` : '<span class="cnt none">—</span>';
        return `<button class="p-item${sel ? ' selected' : ''}" data-pick="${esc(s.id)}">
          <span class="chk">${sel ? I.check(16) : ''}</span>
          <span class="txt"><span class="name">${esc(s.name)}</span>${sub}</span>${cnt}</button>`;
      }).join('')}
      <div class="p-sep"></div>
      <button class="p-item p-manage" data-act="manage"><span class="chk">${I.plus(16)}</span>Manage sheets</button>
    </div>` : '';
  return `<div class="p-picker-wrap">
    <button class="p-picker${state.menuOpen ? ' open' : ''}" data-act="toggle" aria-haspopup="listbox" aria-expanded="${state.menuOpen}">
      <span class="icon">${I.sheet()}</span>
      <span class="txt"><span class="lbl">Sheet</span><span class="val">${esc(label)}</span></span>
      <span class="icon">${I.chevron(14)}</span>
    </button>${items}</div>`;
}

function statusHtml(bugs, openBugs) {
  if (!bugs.length) return '';
  const count = (list) => list.reduce((m, b) => ((m[b.status] = (m[b.status] || 0) + 1), m), {});
  const all = count(bugs);
  const open = count(openBugs);
  const bar = BT.sortStatuses(Object.keys(all)).map((s) =>
    `<span style="flex:${all[s]} 1 0;background:${BT.statusColor(s)}" title="${esc(s)}: ${all[s]}"></span>`).join('');
  const list = BT.sortStatuses(Object.keys(open)).map((s) =>
    `<div><span class="dot" style="background:${BT.statusColor(s)}"></span>${esc(s)}<span class="n">${open[s]}</span></div>`).join('');
  return `<div class="p-status"><div class="stack">${bar}</div>
    ${list ? `<div class="p-status-list">${list}</div>` : ''}</div>`;
}

function groupHtml(openBugs) {
  const key = state.group;
  const blank = BT.BLANK[key];
  const m = new Map();
  for (const b of openBugs) {
    const r = m.get(b[key]) || { name: b[key], n: 0, retest: 0 };
    r.n++;
    if (BT.isRetest(b.status)) r.retest++;
    m.set(b[key], r);
  }
  const rows = [...m.values()].sort((a, b) => (a.name === blank) - (b.name === blank) || b.n - a.n || a.name.localeCompare(b.name));
  const max = Math.max(1, ...rows.map((r) => r.n));
  const shown = rows.slice(0, MAX_ROWS);
  const isQA = key === 'reporter';

  const body = !rows.length
    ? '<span class="p-note">No open bugs.</span>'
    : shown.map((r) => `<div class="p-row${isQA ? ' qa' : ''}${r.name === blank ? ' unassigned' : ''}">
        <span class="who" title="${esc(r.name)}">${esc(r.name)}</span>
        <span class="bar"><span style="width:${(r.n / max) * 100}%"></span></span>
        <span class="n">${r.n}</span>
        ${isQA ? `<span class="retest">${r.retest ? `${r.retest} to retest` : ''}</span>` : ''}
      </div>`).join('')
      + (rows.length > MAX_ROWS ? `<span class="p-more">+${rows.length - MAX_ROWS} more in the dashboard</span>` : '')
      + (isQA ? '<span class="p-note">Open = bugs reported by the tester that are not closed yet.</span>' : '');

  return `<div class="p-group">
    <div class="p-group-head"><span class="lbl">Open bugs by</span>
      <div class="seg" role="tablist">
        <button class="${key === 'assignee' ? 'on' : ''}" data-group="assignee">Developer</button>
        <button class="${key === 'reporter' ? 'on' : ''}" data-group="reporter">Tester</button>
      </div></div>
    ${body}</div>`;
}

async function refresh() {
  if (state.loading) return;
  state.loading = true;
  renderHeader();
  try {
    state.data = await BT.refresh();
  } finally {
    state.loading = false;
    render();
  }
}

document.addEventListener('click', (e) => {
  const act = e.target.closest('[data-act]')?.dataset.act;
  const pick = e.target.closest('[data-pick]');
  const group = e.target.closest('[data-group]');

  if (pick) {
    state.sel = pick.dataset.pick;
    state.menuOpen = false;
    savePrefs();
    render();
    return;
  }
  if (group) {
    state.group = group.dataset.group;
    savePrefs();
    render();
    return;
  }
  if (act === 'toggle') { state.menuOpen = !state.menuOpen; render(); return; }
  if (act === 'manage' || act === 'add') { e.preventDefault(); openDashboard('', '#sources'); return; }
  if (act === 'dashboard') { openDashboard(state.sel ? `?source=${encodeURIComponent(state.sel)}` : ''); return; }

  if (state.menuOpen && !e.target.closest('.p-menu')) { state.menuOpen = false; render(); }
});

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && state.menuOpen) { state.menuOpen = false; render(); e.preventDefault(); }
});

$('#btnSync').addEventListener('click', refresh);

(async function init() {
  state.data = await BT.load();
  const prefs = await chrome.storage.local.get(['popupSource', 'popupGroup']);
  state.sel = state.data.sources.some((s) => s.id === prefs.popupSource) ? prefs.popupSource : '';
  if (!state.sel && state.data.sources.length === 1) state.sel = state.data.sources[0].id;
  state.group = prefs.popupGroup === 'reporter' ? 'reporter' : 'assignee';
  render();
  if (state.data.sources.length && BT.isStale(state.data)) refresh();
})();
