const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = BT.esc;
const I = BT.ICONS;

const S_OPEN = '__open';
const S_CLOSED = '__closed';
const S_RETEST = '__retest';
const STATUS_SPECIAL = { [S_OPEN]: 'Not closed', [S_CLOSED]: 'Closed', [S_RETEST]: 'Waiting for retest' };

const FILTERS = [
  ['sourceId', 'Sheet'], ['status', 'Status'], ['assignee', 'Developer'],
  ['reporter', 'Tester'], ['priority', 'Priority'], ['screen', 'Screen'],
];

const state = {
  data: null,
  filters: { sourceId: '', status: '', assignee: '', reporter: '', priority: '', screen: '', q: '' },
  sort: { key: '', dir: 1 },
  page: 1,
  pageSize: Number(localStorage.getItem('bt.pageSize')) || 25,
  queryKey: '',
  expanded: new Set(),
  loading: false,
  editingTag: false,
};

const settings = () => state.data.settings;
const closed = (b) => BT.isClosed(b.status, settings());
const sourceName = (id) => state.data.sources.find((s) => s.id === id)?.name || '';
const uniq = (list, key) => [...new Set(list.map((b) => b[key]))].sort((a, b) => a.localeCompare(b));
const pct = (n, total) => (total ? Math.round((n / total) * 100) : 0);

function matchStatus(b, f) {
  if (!f) return true;
  if (f === S_OPEN) return !closed(b);
  if (f === S_CLOSED) return closed(b);
  if (f === S_RETEST) return !closed(b) && BT.isRetest(b.status);
  return b.status === f;
}

function filtered(keys = ['sourceId', 'status', 'assignee', 'reporter', 'priority', 'screen', 'q']) {
  const f = state.filters;
  const q = BT.norm(f.q);
  return BT.allBugs(state.data).filter((b) => {
    for (const k of keys) {
      if (!f[k] || k === 'q') continue;
      if (k === 'status') { if (!matchStatus(b, f.status)) return false; }
      else if (b[k] !== f[k]) return false;
    }
    if (keys.includes('q') && q) {
      const hay = BT.norm([b.issueNo, b.jiraId, b.title, b.description, b.comment, b.screen].join(' '));
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

function filterLabel(key, value) {
  if (key === 'sourceId') return sourceName(value);
  if (key === 'status' && STATUS_SPECIAL[value]) return STATUS_SPECIAL[value];
  return value;
}

async function doRefresh(ids) {
  if (state.loading) return;
  state.loading = true;
  renderTopbar();
  try {
    state.data = await BT.refresh(ids);
  } finally {
    state.loading = false;
    render();
  }
}

function goBugs(drill) {
  for (const k of ['status', 'assignee', 'reporter']) state.filters[k] = drill[k] || '';
  state.filters.q = '';
  state.expanded.clear();
  location.hash = '#bugs';
}

function currentView() {
  const v = (location.hash || '').slice(1);
  return ['overview', 'bugs', 'sources'].includes(v) ? v : 'overview';
}

function render() {
  const view = currentView();
  $$('.tabs a').forEach((a) => a.classList.toggle('active', a.dataset.view === view));
  $$('.view').forEach((v) => (v.hidden = v.id !== `view-${view}`));
  renderTopbar();
  if (view === 'overview') renderOverview();
  if (view === 'bugs') renderBugs();
  if (view === 'sources') renderSources();
}

function renderTopbar() {
  const btn = $('#btnRefresh');
  btn.disabled = state.loading || !state.data.sources.length;
  btn.classList.toggle('spin', state.loading);
  $('#syncInfo').textContent = state.loading
    ? 'Syncing…'
    : state.data.sources.length ? `Synced ${BT.timeAgo(BT.lastSync(state.data))}` : '';
}

function errorAlert() {
  const n = state.data.sources.filter((s) => state.data.cache[s.id]?.error).length;
  if (!n) return '';
  return `<div class="alert"><span class="dot"></span>${n} sheet${n > 1 ? 's' : ''} could not be synced. Showing data from the last successful sync. <a href="#sources">View sources</a></div>`;
}

function emptyHtml() {
  if (!state.data.sources.length) {
    return `<div class="empty">No Google Sheet connected yet. <a href="#sources">Add a sheet</a> to get started.</div>`;
  }
  return `<div class="empty">No bugs match the current filters.</div>`;
}

function pillSelect(key, label, options) {
  const cur = state.filters[key];
  const curLabel = cur ? filterLabel(key, cur) : 'All';
  return `<label class="pill-select"><span class="pill-label">${esc(label)}</span>
    <span class="pill-value">${esc(curLabel)}</span><span class="icon">${I.chevron()}</span>
    <select data-filter="${key}"><option value="">All</option>
      ${options.map(([v, l]) => `<option value="${esc(v)}"${v === cur ? ' selected' : ''}>${esc(l)}</option>`).join('')}
    </select></label>`;
}

function person(name, blank) {
  return `<span class="person${blank ? ' unassigned' : ''}">${esc(name)}</span>`;
}

function progress(done, total) {
  const p = pct(done, total);
  return `<div class="progress"><div class="track"><span style="width:${p}%"></span></div><span class="pct">${p}%</span></div>`;
}

const drillAttr = (obj) => `data-drill="${esc(JSON.stringify(obj))}"`;

function renderOverview() {
  const el = $('#view-overview');
  const all = BT.allBugs(state.data);
  const bugs = filtered(['sourceId', 'priority', 'screen']);
  const src = state.filters.sourceId;
  const n = state.data.sources.length;
  const eyebrow = src ? sourceName(src) : n ? `All sheets · ${n} connected` : 'No sheets connected';

  const head = `
    <div class="page-head">
      <div class="title-stack"><span class="eyebrow">${esc(eyebrow)}</span><h1 class="h1">Overview</h1></div>
      <div class="filters">
        ${pillSelect('sourceId', 'Sheet', state.data.sources.map((s) => [s.id, s.name]))}
        ${pillSelect('priority', 'Priority', uniq(all, 'priority').map((v) => [v, v]))}
        ${pillSelect('screen', 'Screen', uniq(all, 'screen').map((v) => [v, v]))}
      </div>
    </div>`;

  if (!bugs.length) { el.innerHTML = errorAlert() + head + emptyHtml(); return; }

  const statuses = BT.sortStatuses(uniq(bugs, 'status'));
  const byStatus = {};
  bugs.forEach((b) => (byStatus[b.status] = (byStatus[b.status] || 0) + 1));
  const closedN = bugs.filter(closed).length;
  const openN = bugs.length - closedN;
  const devN = uniq(bugs, 'assignee').filter((x) => x !== BT.BLANK.assignee).length;
  const qaN = uniq(bugs, 'reporter').filter((x) => x !== BT.BLANK.reporter).length;

  el.innerHTML = `
    ${errorAlert()}
    ${head}
    <div class="kpis">
      <a class="kpi" ${drillAttr({ status: S_OPEN })}><span class="kpi-label">Open bugs</span>
        <div class="kpi-hero"><span class="kpi-value">${openN}</span><span class="of">of ${bugs.length} total</span></div></a>
      <a class="kpi" ${drillAttr({ status: S_CLOSED })}><span class="kpi-label">Closed</span><span class="kpi-value">${closedN}</span></a>
      <div class="kpi"><span class="kpi-label">Completion</span><span class="kpi-value">${pct(closedN, bugs.length)}%</span></div>
      <div class="kpi"><span class="kpi-label">Developers</span><span class="kpi-value">${devN}</span></div>
      <div class="kpi"><span class="kpi-label">Testers</span><span class="kpi-value">${qaN}</span></div>
    </div>

    <div class="section">
      <div class="section-head"><h2 class="h2">By status</h2><span class="meta">${bugs.length} bugs</span></div>
      <div class="stack">${statuses.map((s) =>
        `<span style="flex:${byStatus[s]} 1 0;background:${BT.statusColor(s)}" title="${esc(s)}: ${byStatus[s]}"></span>`).join('')}</div>
      <div class="legend">${statuses.map((s) => `
        <a ${drillAttr({ status: s })}><span class="dot${BT.statusColor(s) === BT.COLORS.faint ? ' faint' : ''}" style="background:${BT.statusColor(s)}"></span>
          <span class="legend-name">${esc(s)}</span><b>${byStatus[s]}</b></a>`).join('')}</div>
    </div>

    ${devTable(bugs, statuses)}
    ${qaTable(bugs)}
  `;
}

function groupBy(bugs, key) {
  const m = new Map();
  for (const b of bugs) {
    if (!m.has(b[key])) m.set(b[key], []);
    m.get(b[key]).push(b);
  }
  return m;
}

const thDot = (color) => `<span class="dot" style="background:${color}"></span>`;

function devTable(bugs, statuses) {
  const blank = BT.BLANK.assignee;
  const rows = [...groupBy(bugs, 'assignee')].map(([name, list]) => {
    const counts = {};
    list.forEach((b) => (counts[b.status] = (counts[b.status] || 0) + 1));
    const done = list.filter(closed).length;
    return { name, counts, total: list.length, open: list.length - done, done };
  }).sort((a, b) => (a.name === blank) - (b.name === blank) || b.open - a.open || b.total - a.total || a.name.localeCompare(b.name));

  const cls = (s) => (BT.isClosed(s, settings()) ? 'dim' : BT.statusColor(s) === BT.COLORS.accent ? 'open' : '');
  return `
    <div class="section">
      <div class="section-head"><h2 class="h2">By developer</h2><span class="meta">Assignee · sorted by open bugs</span></div>
      <div class="table-wrap"><table class="data">
        <thead><tr><th>Developer</th>${statuses.map((s) => `<th class="num">${thDot(BT.statusColor(s))}${esc(s)}</th>`).join('')}
          <th class="num">Total</th><th class="progress-cell">Progress</th></tr></thead>
        <tbody>${rows.map((r) => `<tr>
          <td><a class="cell" ${drillAttr({ assignee: r.name })}>${person(r.name, r.name === blank)}</a></td>
          ${statuses.map((s) => {
            const n = r.counts[s] || 0;
            return n ? `<td class="num ${cls(s)}"><a class="cell" ${drillAttr({ assignee: r.name, status: s })}>${n}</a></td>`
              : '<td class="num zero">–</td>';
          }).join('')}
          <td class="num strong">${r.total}</td>
          <td class="progress-cell">${progress(r.done, r.total)}</td>
        </tr>`).join('')}</tbody>
      </table></div>
    </div>`;
}

function qaTable(bugs) {
  const blank = BT.BLANK.reporter;
  const rows = [...groupBy(bugs, 'reporter')].map(([name, list]) => {
    const done = list.filter(closed).length;
    const retest = list.filter((b) => !closed(b) && BT.isRetest(b.status)).length;
    return { name, total: list.length, open: list.length - done, retest, done };
  }).sort((a, b) => (a.name === blank) - (b.name === blank) || b.open - a.open || b.total - a.total);

  const numCell = (n, drill, cls = '') => (n
    ? `<td class="num ${cls}"><a class="cell" ${drillAttr(drill)}>${n}</a></td>`
    : '<td class="num zero">–</td>');

  return `
    <div class="section">
      <div class="section-head"><h2 class="h2">By tester</h2><span class="meta">Reporter</span></div>
      <div class="table-wrap"><table class="data">
        <thead><tr><th>Tester</th><th class="num">Reported</th><th class="num">${thDot(BT.statusColor('open'))}Still open</th>
          <th class="num">${thDot(BT.statusColor('retest'))}Waiting for retest</th><th class="num">${thDot(BT.statusColor('done'))}Closed</th><th class="progress-cell">Progress</th></tr></thead>
        <tbody>${rows.map((r) => `<tr>
          <td style="width:240px"><a class="cell" ${drillAttr({ reporter: r.name })}>${person(r.name, r.name === blank)}</a></td>
          <td class="num strong" style="width:120px">${r.total}</td>
          ${numCell(r.open, { reporter: r.name, status: S_OPEN }, 'open')}
          ${numCell(r.retest, { reporter: r.name, status: S_RETEST })}
          ${numCell(r.done, { reporter: r.name, status: S_CLOSED }, 'dim')}
          <td class="progress-cell">${progress(r.done, r.total)}</td>
        </tr>`).join('')}</tbody>
      </table></div>
    </div>`;
}

const COLS = [
  ['', '#', 'c-no'], ['jiraId', 'Jira ID', 'c-jira'], ['title', 'Title', 'c-title'],
  ['status', 'Status', 'c-status'], ['priority', 'Priority', 'c-prio'], ['assignee', 'Developer', 'c-person'],
  ['reporter', 'Tester', 'c-person c-qa'], ['screen', 'Screen', 'c-screen'],
];

function prioClass(p) {
  const n = BT.norm(p);
  if (/highest|high|critical|blocker|urgent/.test(n)) return 'high';
  if (/low/.test(n)) return 'low';
  return '';
}

function jiraLink(id, src) {
  if (!id) return '';
  const jira = BT.jiraInfo(src?.jiraUrl);
  if (!jira || !/^[A-Za-z][A-Za-z0-9_]*-\d+$/.test(id)) return esc(id);
  return `<a href="${esc(jira.browse + encodeURIComponent(id))}" target="_blank" rel="noopener">${esc(id)}</a>`;
}

function linkify(escaped) {
  return escaped.replace(/https?:\/\/[^\s<]+/g, (u) => `<a href="${u}" target="_blank" rel="noopener">${u}</a>`);
}

function formatText(text) {
  return linkify(esc(text)).replace(
    /^(\s*)(pre-?condition|actual result|expected result|steps to reproduce|steps|note)(\s*:)/gim,
    '$1<b>$2</b>$3');
}

function renderBugs() {
  const all = BT.allBugs(state.data);
  const bugs = filtered();
  const f = state.filters;

  $('#bugsAlert').innerHTML = errorAlert();
  $('#bugCount').textContent = `${bugs.length} of ${all.length}`;
  if ($('#search').value !== f.q) $('#search').value = f.q;

  const active = FILTERS.filter(([k]) => f[k]);
  $('#chips').innerHTML = active.map(([k, l]) =>
    `<button class="chip" data-clear="${k}" title="Remove filter"><span class="k">${l}</span><span class="v">${esc(filterLabel(k, f[k]))}</span><span class="x">${I.close()}</span></button>`
  ).join('');
  $('#btnClearAll').hidden = !active.length && !f.q;
  renderFilterPanel(all);

  const el = $('#bugsTable');
  if (!bugs.length) { el.innerHTML = emptyHtml(); return; }

  const { key, dir } = state.sort;
  const srcIdx = Object.fromEntries(state.data.sources.map((s, i) => [s.id, i]));
  const sheetOrder = (a, b) => srcIdx[a.sourceId] - srcIdx[b.sourceId] || a.row - b.row;
  const num = (v) => (v !== '' && !isNaN(v) ? Number(v) : null);
  bugs.sort((a, b) => {
    if (!key) return sheetOrder(a, b) * dir;
    const x = a[key], y = b[key];
    const nx = num(x), ny = num(y);
    const c = nx !== null && ny !== null ? nx - ny : String(x).localeCompare(String(y));
    return c * dir || sheetOrder(a, b);
  });

  const queryKey = JSON.stringify([f, state.sort]);
  if (queryKey !== state.queryKey) { state.queryKey = queryKey; state.page = 1; }
  const size = state.pageSize;
  const pages = Math.max(1, Math.ceil(bugs.length / size));
  state.page = Math.min(Math.max(1, state.page), pages);
  const start = (state.page - 1) * size;
  const pageBugs = bugs.slice(start, start + size);

  const multi = state.data.sources.length > 1;
  el.innerHTML = `<table class="data bugs">
    <thead><tr>${COLS.map(([k, l, c]) => `<th class="${c} sortable${key === k ? ' sorted' : ''}" data-sort="${k}" title="${k ? `Sort by ${l}` : 'Sheet order'}">${l}${key === k && k ? (dir > 0 ? ' ↑' : ' ↓') : ''}</th>`).join('')}<th class="c-open"></th></tr></thead>
    <tbody>${pageBugs.map((b, i) => {
      const id = `${b.sourceId}:${b.row}`;
      const open = state.expanded.has(id);
      const src = state.data.sources.find((s) => s.id === b.sourceId);
      const sheetUrl = BT.sheetRowUrl(src, b.row);
      const color = BT.statusColor(b.status);
      const row = `<tr class="bug${open ? ' expanded' : ''}" data-id="${esc(id)}">
        <td class="c-no">${start + i + 1}</td>
        <td class="c-jira">${jiraLink(b.jiraId, src)}</td>
        <td class="c-title" title="${esc(b.title)}">${esc(b.title)}</td>
        <td class="c-status"><span class="status"><span class="dot${color === BT.COLORS.faint ? ' faint' : ''}" style="background:${color}"></span>${esc(b.status)}</span></td>
        <td class="c-prio ${prioClass(b.priority)}">${esc(b.priority)}</td>
        <td class="c-person">${esc(b.assignee)}</td>
        <td class="c-person c-qa">${esc(b.reporter)}</td>
        <td class="c-screen" title="${esc(b.screen)}">${esc(b.screen)}</td>
        <td class="c-open"><a href="${esc(sheetUrl)}" target="_blank" rel="noopener" title="Open row in Google Sheet">${I.external()}</a></td>
      </tr>`;
      if (!open) return row;
      const shots = (b.screenshot.match(/https?:\/\/[^\s,]+/g) || []);
      return row + `<tr class="detail"><td class="pad"></td><td class="pad"></td><td colspan="${COLS.length - 1}">
        <div class="detail-grid">
          <div class="detail-main">
            <div class="kv"><span class="k">Description</span><span class="v">${b.description ? formatText(b.description) : '<span class="muted">No description</span>'}</span></div>
            ${b.comment ? `<div class="kv"><span class="k">Comment</span><span class="v">${formatText(b.comment)}</span></div>` : ''}
          </div>
          <div class="detail-side">
            <div class="kv"><span class="k">In sheet</span><span class="v">${multi ? `${esc(sourceName(b.sourceId))} · ` : ''}${b.issueNo ? `Issue #${esc(b.issueNo)} · ` : ''}Row ${b.row}</span></div>
            <div class="kv"><span class="k">Type</span><span class="v">${esc(b.type || '—')}</span></div>
            <div class="kv"><span class="k">Retest</span><span class="v${b.retest ? '' : ' muted'}">${esc(b.retest || 'Not yet')}</span></div>
            <div class="kv"><span class="k">In Jira</span><span class="v">${esc(b.inJira || '—')}</span></div>
            ${shots.length ? `<div class="kv"><span class="k">Attachments</span><span class="v">${shots.map((u, i) =>
              `<a href="${esc(u)}" target="_blank" rel="noopener">Screenshot ${i + 1}</a>`).join('<br>')}</span></div>`
              : b.screenshot ? `<div class="kv"><span class="k">Attachments</span><span class="v">${esc(b.screenshot)}</span></div>` : ''}
            <a class="open-sheet" href="${esc(sheetUrl)}" target="_blank" rel="noopener">Open in Google Sheet ${I.external(14)}</a>
          </div>
        </div></td></tr>`;
    }).join('')}</tbody></table>
    ${pagerHtml(bugs.length, start, pageBugs.length, pages)}`;
}

function pagerHtml(total, start, shown, pages) {
  const p = state.page;
  const sizes = [25, 50, 100];
  const arrow = (d) => `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
  return `<div class="pager">
    <span class="pager-info">Showing <b>${start + 1}–${start + shown}</b> of <b>${total}</b></span>
    <label class="pager-size">Rows per page
      <select id="pageSize">${sizes.map((s) => `<option value="${s}"${s === state.pageSize ? ' selected' : ''}>${s}</option>`).join('')}</select>
    </label>
    ${pages > 1 ? `<div class="pager-pages">
      <button class="pg" data-page="${p - 1}" ${p === 1 ? 'disabled' : ''} aria-label="Previous page" title="Previous page">${arrow('<path d="M19 12H5M11 18l-6-6 6-6"/>')}</button>
      <span class="pg-label">Page <b>${p}</b> of <b>${pages}</b></span>
      <button class="pg" data-page="${p + 1}" ${p === pages ? 'disabled' : ''} aria-label="Next page" title="Next page">${arrow('<path d="M5 12h14M13 6l6 6-6 6"/>')}</button>
    </div>` : ''}
  </div>`;
}

function renderFilterPanel(all) {
  const panel = $('#filterPanel');
  if (panel.hidden) return;
  const f = state.filters;
  const opts = {
    sourceId: state.data.sources.map((s) => [s.id, s.name]),
    status: [[S_OPEN, STATUS_SPECIAL[S_OPEN]], [S_CLOSED, STATUS_SPECIAL[S_CLOSED]], [S_RETEST, STATUS_SPECIAL[S_RETEST]],
      ...BT.sortStatuses(uniq(all, 'status')).map((v) => [v, v])],
    assignee: uniq(all, 'assignee').map((v) => [v, v]),
    reporter: uniq(all, 'reporter').map((v) => [v, v]),
    priority: uniq(all, 'priority').map((v) => [v, v]),
    screen: uniq(all, 'screen').map((v) => [v, v]),
  };
  panel.innerHTML = FILTERS.map(([k, l]) => `
    <label class="field"><span class="field-label">${l}</span>
      <select class="select" data-filter="${k}"><option value="">All</option>
        ${opts[k].map(([v, t]) => `<option value="${esc(v)}"${v === f[k] ? ' selected' : ''}>${esc(t)}</option>`).join('')}
      </select></label>`).join('');
}

function renderSources() {
  const { sources, cache } = state.data;
  const total = sources.reduce((a, s) => a + (cache[s.id]?.bugs.length || 0), 0);
  $('#sourcesMeta').textContent = sources.length ? `${sources.length} sheet${sources.length > 1 ? 's' : ''} · ${total} bugs` : '';

  $('#sourceList').innerHTML = sources.length ? `<table class="data sources">
    <thead><tr><th class="s-sheet">Sheet</th><th class="s-jira">Jira</th><th class="num s-bugs">Bugs</th><th class="s-status">Status</th><th class="s-actions"></th></tr></thead>
    <tbody>${sources.map((s) => {
      const c = cache[s.id];
      const err = c?.error;
      const status = !c ? '<span class="muted">Not synced yet</span>'
        : err ? `<span class="sync-err"><span class="dot" style="background:var(--accent)"></span>No access</span>`
          : `<span class="sync-ok">${I.check()}Synced ${BT.timeAgo(c.fetchedAt)}</span>`;
      const link = s.url.replace(/^https?:\/\//, '');
      const jira = BT.jiraInfo(s.jiraUrl);
      const jiraCell = jira
        ? `<a class="jira-link" href="${esc(jira.url)}" target="_blank" rel="noopener" title="${esc(jira.url)}"><span class="t">${esc(jira.label)}</span>${I.external(14)}</a>`
        : `<button class="jira-add" data-act="jira" data-id="${s.id}">${I.plus(12)}Add Jira link</button>`;
      return `<tr class="${err ? 'has-error' : ''}">
        <td class="s-sheet"><span class="name" title="${esc(s.name)}">${esc(s.name)}</span>
          <a class="url" href="${esc(s.url)}" target="_blank" rel="noopener" title="${esc(s.url)}">${esc(link)}</a></td>
        <td class="s-jira">${jiraCell}</td>
        <td class="num s-bugs ${err ? 'dim' : 'strong'}">${c ? c.bugs.length : '–'}</td>
        <td class="s-status">${status}</td>
        <td class="s-actions">
          <button class="link" data-act="reload" data-id="${s.id}">Reload</button>
          <button class="link" data-act="edit" data-id="${s.id}">Edit</button>
          <button class="link link-muted" data-act="del" data-id="${s.id}">Remove</button>
        </td></tr>
        ${err ? `<tr class="error-row"><td></td><td colspan="4">${esc(err.replace(/\.?\s*$/, '.'))}${c.fetchedAt ? ` Showing data from the last sync, ${BT.timeAgo(c.fetchedAt)}.` : ''}</td></tr>` : ''}`;
    }).join('')}</tbody></table>`
    : '<div class="empty">No sheets yet. Paste a Google Sheet link above to connect one.</div>';

  renderSettings();
}

function renderSettings() {
  const f = $('#settingsForm');
  const s = settings();
  const mins = String(s.staleMinutes || 10);
  if (![...f.staleMinutes.options].some((o) => o.value === mins)) {
    f.staleMinutes.insertAdjacentHTML('beforeend', `<option value="${esc(mins)}">Every ${esc(mins)} minutes</option>`);
  }
  f.staleMinutes.value = mins;

  $('#closedTags').innerHTML = (s.closedStatuses || []).map((t, i) =>
    `<button type="button" class="tag" data-remove-tag="${i}" title="Remove">${esc(t)}<span class="x">${I.close(11)}</span></button>`).join('')
    + (state.editingTag
      ? '<input class="tag-input" id="tagInput" placeholder="Status name ↵">'
      : `<button type="button" class="btn-dashed tag-add" id="btnAddTag">${I.plus(11)}Add</button>`);
  if (state.editingTag) $('#tagInput').focus();

  const closedSet = new Set((s.closedStatuses || []).map(BT.norm));
  const found = BT.sortStatuses(uniq(BT.allBugs(state.data), 'status'))
    .filter((v) => v !== BT.BLANK.status && !closedSet.has(BT.norm(v)) && !OPEN_HINT.test(BT.norm(v)) && !BT.isRetest(v));
  $('#statusSuggest').hidden = !found.length;
  $('#statusSuggest').innerHTML = found.length
    ? '<span class="lbl">Also in your sheets</span>' + found.map((v) =>
      `<button type="button" class="tag-suggest" data-suggest="${esc(v)}" title="Count “${esc(v)}” as closed">${I.plus(10)}${esc(v)}</button>`).join('')
    : '';
  if (!$('#settingsSaved').dataset.flash) $('#settingsSaved').innerHTML = `${I.check(13)}Changes are saved automatically`;
}

const OPEN_HINT = /^(new|open|to do|todo|reopen|reopened|in progress)$/;

async function saveSettings(patch) {
  state.data.settings = { ...settings(), ...patch };
  await BT.save({ settings: state.data.settings });
  const note = $('#settingsSaved');
  note.dataset.flash = '1';
  note.innerHTML = `${I.check(13)}Saved`;
  clearTimeout(saveSettings.t);
  saveSettings.t = setTimeout(() => {
    delete note.dataset.flash;
    note.innerHTML = `${I.check(13)}Changes are saved automatically`;
  }, 1500);
}

function bindEvents() {
  window.addEventListener('hashchange', render);
  $('#btnRefresh').addEventListener('click', () => doRefresh());

  document.addEventListener('change', (e) => {
    const k = e.target.dataset?.filter;
    if (!k) return;
    state.filters[k] = e.target.value;
    state.expanded.clear();
    render();
  });

  $('#view-overview').addEventListener('click', (e) => {
    const a = e.target.closest('[data-drill]');
    if (a) goBugs(JSON.parse(a.dataset.drill));
  });

  let t;
  $('#search').addEventListener('input', (e) => {
    clearTimeout(t);
    t = setTimeout(() => { state.filters.q = e.target.value; renderBugs(); }, 150);
  });
  $('#chips').addEventListener('click', (e) => {
    const c = e.target.closest('[data-clear]');
    if (c) { state.filters[c.dataset.clear] = ''; renderBugs(); }
  });
  $('#btnClearAll').addEventListener('click', () => {
    for (const k of Object.keys(state.filters)) state.filters[k] = '';
    renderBugs();
  });
  $('#btnAddFilter').addEventListener('click', () => {
    const p = $('#filterPanel');
    p.hidden = !p.hidden;
    $('#btnAddFilter').innerHTML = p.hidden ? `${I.plus()}Add filter` : `${I.close()}Hide filters`;
    renderBugs();
  });
  $('#bugsTable').addEventListener('change', (e) => {
    if (e.target.id !== 'pageSize') return;
    state.pageSize = Number(e.target.value) || 25;
    localStorage.setItem('bt.pageSize', String(state.pageSize));
    state.page = 1;
    renderBugs();
  });
  $('#bugsTable').addEventListener('click', (e) => {
    const pg = e.target.closest('[data-page]');
    if (pg) {
      if (pg.disabled) return;
      state.page = Number(pg.dataset.page);
      renderBugs();
      $('#view-bugs').scrollIntoView({ block: 'start' });
      return;
    }
    const th = e.target.closest('[data-sort]');
    if (th) {
      const k = th.dataset.sort;
      state.sort = { key: k, dir: state.sort.key === k ? -state.sort.dir : 1 };
      renderBugs();
      return;
    }
    if (e.target.closest('a')) return;
    const row = e.target.closest('tr.bug');
    if (!row) return;
    const id = row.dataset.id;
    if (state.expanded.has(id)) state.expanded.delete(id); else state.expanded.add(id);
    renderBugs();
  });

  const form = $('#sourceForm');
  const showError = (msg) => { $('#formError').textContent = msg; $('#formError').hidden = !msg; };
  const resetForm = () => {
    form.reset(); form.id.value = '';
    $('#formTitle').textContent = 'Add a sheet';
    $('#btnConnect').textContent = 'Connect';
    $('#btnCancelEdit').hidden = true;
    showError('');
  };
  $('#btnCancelEdit').addEventListener('click', resetForm);
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const url = form.url.value.trim();
    if (!BT.parseSheetUrl(url)) { showError('This is not a Google Sheet link. It should look like docs.google.com/spreadsheets/d/…'); return; }
    const sources = state.data.sources;
    const id = form.id.value || crypto.randomUUID();
    const jiraUrl = form.jiraUrl.value.trim();
    if (jiraUrl && !BT.jiraInfo(jiraUrl)) { showError('The Jira link should start with https://, e.g. https://yourteam.atlassian.net/projects/KEY/versions/…'); return; }
    const item = { id, name: form.name.value.trim(), url, jiraUrl: jiraUrl ? BT.jiraInfo(jiraUrl).url : '' };
    const idx = sources.findIndex((s) => s.id === id);
    if (idx >= 0) sources[idx] = item; else sources.push(item);
    await BT.save({ sources });
    resetForm();
    await doRefresh([id]);
  });

  $('#sourceList').addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-act]');
    if (!btn) return;
    const id = btn.dataset.id;
    const src = state.data.sources.find((s) => s.id === id);
    if (btn.dataset.act === 'reload') await doRefresh([id]);
    if (btn.dataset.act === 'edit' || btn.dataset.act === 'jira') {
      form.id.value = src.id; form.name.value = src.name; form.url.value = src.url; form.jiraUrl.value = src.jiraUrl || '';
      $('#formTitle').textContent = `Edit “${src.name}”`;
      $('#btnConnect').textContent = 'Save';
      $('#btnCancelEdit').hidden = false;
      form.scrollIntoView({ block: 'start', behavior: 'smooth' });
      (btn.dataset.act === 'jira' ? form.jiraUrl : form.name).focus({ preventScroll: true });
    }
    if (btn.dataset.act === 'del' && confirm(`Remove “${src.name}”? Bugs from this sheet will no longer be shown.`)) {
      state.data.sources = state.data.sources.filter((s) => s.id !== id);
      delete state.data.cache[id];
      if (state.filters.sourceId === id) state.filters.sourceId = '';
      await BT.save({ sources: state.data.sources, cache: state.data.cache });
      render();
    }
  });

  const sf = $('#settingsForm');
  sf.addEventListener('submit', (e) => e.preventDefault());
  sf.staleMinutes.addEventListener('change', () => saveSettings({ staleMinutes: Number(sf.staleMinutes.value) || 10 }));
  $('#closedTags').addEventListener('click', async (e) => {
    const rm = e.target.closest('[data-remove-tag]');
    if (rm) {
      const list = [...settings().closedStatuses];
      list.splice(Number(rm.dataset.removeTag), 1);
      await saveSettings({ closedStatuses: list });
      renderSettings();
    }
    if (e.target.closest('#btnAddTag')) { state.editingTag = true; renderSettings(); }
  });
  $('#statusSuggest').addEventListener('click', async (e) => {
    const b = e.target.closest('[data-suggest]');
    if (!b) return;
    await saveSettings({ closedStatuses: [...settings().closedStatuses, b.dataset.suggest] });
    render();
  });
  $('#closedTags').addEventListener('keydown', async (e) => {
    if (e.target.id !== 'tagInput') return;
    if (e.key === 'Escape') { state.editingTag = false; renderSettings(); }
    if (e.key === 'Enter') {
      e.preventDefault();
      const v = e.target.value.trim();
      const list = settings().closedStatuses || [];
      state.editingTag = false;
      if (v && !list.some((x) => BT.norm(x) === BT.norm(v))) await saveSettings({ closedStatuses: [...list, v] });
      renderSettings();
    }
  });
  $('#closedTags').addEventListener('focusout', (e) => {
    if (e.target.id === 'tagInput') setTimeout(() => { if (state.editingTag) { state.editingTag = false; renderSettings(); } }, 100);
  });

  chrome.storage.onChanged.addListener(async (changes, area) => {
    if (area !== 'local' || state.loading || !(changes.cache || changes.sources)) return;
    state.data = await BT.load();
    render();
  });
}

(async function init() {
  $('#refreshIcon').innerHTML = I.refresh(14);
  $('#searchIcon').innerHTML = I.search();
  $('#btnAddFilter').innerHTML = `${I.plus()}Add filter`;

  state.data = await BT.load();
  const params = new URLSearchParams(location.search);
  const src = params.get('source');
  if (src && state.data.sources.some((s) => s.id === src)) state.filters.sourceId = src;
  if (!location.hash) history.replaceState(null, '', (state.data.sources.length ? '#overview' : '#sources'));

  bindEvents();
  render();
  if (state.data.sources.length && BT.isStale(state.data)) doRefresh();
  setInterval(renderTopbar, 30000);
})();
