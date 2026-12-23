// Built from page.html by build.py.
{
const SHEET = window.sheetBackend; // set by sheets.js on the GitHub Pages version
const LIVE = SHEET || (typeof google !== 'undefined' && google.script && google.script.run);
const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
const DAY = '2026-12-24', ZONE = 'Pacific/Auckland';
const TICK = '<span class="box"><svg viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="3" aria-hidden="true"><path d="M3 9l4 4 8-9"/></svg></span>';
let rows = null, view = 'pack', filter = 'todo', open = '', orders = [], undo = null, undoTimer = 0, touched = 0, busy = false, stamp = 0, lastOk = '', loading = false;
const queue = [];
// Orders finished on this screen stay where they are for a while, so nothing jumps under a finger.
const keep = new Set();

// ---- talking to the sheet (or to made-up orders in the preview) ----
let demo = [];
function call(fn, arg) {
  if (SHEET) return SHEET[fn](arg);
  if (LIVE) return new Promise((ok, no) => {
    const timer = setTimeout(() => no(new Error('TIMEOUT')), 30000);
    const run = google.script.run
      .withSuccessHandler(v => { clearTimeout(timer); ok(v); })
      .withFailureHandler(e => { clearTimeout(timer); no(e); });
    arg === undefined ? run[fn]() : run[fn](arg);
  });
  if (fn === 'saveTicks') arg.forEach(c => { demo.find(r => r.row === c.row)[c.field] = c.value; });
  return Promise.resolve(JSON.parse(JSON.stringify(demo)));
}
function explain(e) {
  const m = String(e && e.message || e);
  if (/SIGN_IN/.test(m)) return '';
  if (/LIST_CHANGED/.test(m)) return 'The sheet was changed by someone else. The list is now up to date, so please tick that again.';
  if (/permission|access|authori[sz]/i.test(m)) return 'This Google account has not been let into the order list. Ask whoever runs the list to share the sheet with it, then reopen this page.';
  return 'Can’t reach the order list. Check the internet connection.';
}
// Ticks that are not saved yet stay on screen over whatever the sheet last said.
function shown() {
  return rows.map(r => {
    const o = { ...r, wait: false };
    queue.flat().forEach(c => { if (c.row === r.row && c.key === r.key) { o[c.field] = c.value; o.wait = true; } });
    return o;
  });
}
function accept(fresh) {
  rows = fresh;
  lastOk = new Date().toLocaleTimeString('en-NZ', { hour: 'numeric', minute: '2-digit' });
}
async function refresh() {
  if (busy || loading) return;
  loading = true; const mine = stamp;
  try {
    const fresh = await call('getOrders');
    if (mine === stamp && !busy) { accept(fresh); $('msg').textContent = ''; draw(); }
  } catch (e) {
    const text = explain(e);
    if (/has not been let in/.test(text)) { rows = null; keep.clear(); for (const id of ['list', 'chips', 'tabs']) put(id, ''); $('undo').hidden = true; }
    else if (!rows) put('list', text ? '<p class="none">No orders loaded yet. Trying again shortly.</p>' : '');
    $('msg').textContent = text + (text && rows ? ' Showing the list from ' + lastOk + '.' : '');
  }
  loading = false;
}
function save(changes) {
  if (!changes.length) return;
  stamp++; queue.push(changes); draw(); pump();
}
async function pump() {
  if (busy) return;
  busy = true;
  while (queue.length) {
    try { const fresh = await call('saveTicks', queue[0]); queue.shift(); accept(fresh); $('msg').textContent = ''; }
    catch (e) {
      // Drop everything waiting: a later tick may depend on the one that failed.
      queue.length = 0; $('undo').hidden = true; const text = explain(e);
      try { accept(await call('getOrders')); } catch (_) {}
      $('msg').textContent = /LIST_CHANGED/.test(String(e && e.message || e)) ? text : 'That tick may not have saved. ' + text;
    }
    draw();
  }
  busy = false;
}

// ---- drawing ----
function minutes(t) {
  const m = /^(\d{1,2})(?:[:.](\d{2}))?(?::\d{2})?\s*([ap])?\.?m?\.?$/i.exec(t);
  if (!m) return 9999;
  let h = +m[1]; const p = (m[3] || '').toLowerCase();
  if (p === 'p' && h < 12) h += 12; if (p === 'a' && h === 12) h = 0;
  return h * 60 + +(m[2] || 0);
}
const num = q => parseFloat(q) || 0;
const plural = (n, w) => n + ' ' + w + (n === 1 ? '' : 's');
// Minutes since midnight on the pickup day, or null on any other day. The preview pretends it is 8:40 am.
function clock() {
  if (!LIVE) return 520;
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: ZONE, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date()).map(x => [x.type, x.value]));
  return p.year + '-' + p.month + '-' + p.day === DAY ? p.hour * 60 + +p.minute : null;
}
function group() {
  const map = new Map(), all = shown(), phones = new Map();
  const who = r => JSON.stringify([r.time, r.customer.toLowerCase().replace(/\s+/g, ' ')]), digits = r => r.phone.replace(/\D/g, '');
  all.forEach(r => { if (digits(r)) phones.set(who(r), (phones.get(who(r)) || new Set()).add(digits(r))); });
  all.forEach(r => {
    // A phone number written on only some of an order's rows must not split it into two cards.
    const known = phones.get(who(r));
    const k = who(r) + (digits(r) || (r.customer && known && known.size === 1 ? [...known][0] : ''));
    if (!map.has(k)) map.set(k, { k, time: r.time, at: minutes(r.time), customer: r.customer || 'No name', phone: r.phone, items: [] });
    map.get(k).items.push(r); map.get(k).phone = map.get(k).phone || r.phone;
  });
  orders = [...map.values()].sort((a, b) => a.at - b.at || a.customer.localeCompare(b.customer));
  orders.forEach(o => {
    o.left = o.items.filter(x => !x.packed && !x.picked); o.gone = o.items.every(x => x.picked);
    o.check = o.items.some(x => x.check);
  });
}
const item = (x, o, main) => '<button class="item" data-act="tick" data-row="' + x.row + '" aria-pressed="' + (x.packed || x.picked) + '" aria-label="Packed: ' + esc(x.qty + ' ' + x.item + ', ' + o.customer) + '">' + TICK +
  '<span class="qty">' + esc(x.qty) + '</span><span class="what">' + (main || '<span>' + esc(x.item) + '</span>') + (x.notes ? '<b>' + esc(x.notes) + '</b>' : '') + (x.check ? '<mark>Check: ' + esc(x.check) + '</mark>' : '') + '</span></button>';
const call_ = o => o.phone ? '<a class="call" href="tel:' + esc(o.phone.replace(/[^\d+]/g, '')) + '">Call ' + esc(o.phone) + '</a>' : '';
const at = o => orders.indexOf(o);
function packCard(o) {
  return '<article><div class="top"><strong>' + esc(o.customer) + '</strong>' +
    (o.gone ? '<span class="pill ok">Picked up</span>' : !o.left.length ? '<span class="pill ok">Packed</span>' : o.left.length > 1 ? '<button data-act="packall" data-o="' + at(o) + '">Pack all</button>' : '') + '</div>' +
    o.items.map(x => item(x, o)).join('') + (o.check ? call_(o) : '') + '</article>';
}
function pickCard(o) {
  const on = open === o.k, part = o.items.some(x => x.picked);
  const status = o.gone ? '<span class="pill ok">Picked up</span>' : o.left.length ? '<span class="pill">' + o.left.length + ' not packed</span>' : '<span class="pill ok">Ready</span>';
  return '<article><button class="top" data-act="open" data-o="' + at(o) + '" aria-expanded="' + on + '"><span><strong>' + esc(o.customer) + '</strong><small>' + plural(o.items.reduce((n, x) => n + num(x.qty), 0), 'item') + (o.phone ? ', ' + esc(o.phone) : '') + '</small></span>' + status + '</button>' +
    (on ? o.items.map(x => item(x, o)).join('') + call_(o) + '<div class="act">' + (o.gone ? '<button class="alt" data-act="back" data-o="' + at(o) + '">Not picked up yet</button>'
      : '<button' + (o.left.length ? ' class="alt"' : '') + ' data-act="gone" data-o="' + at(o) + '">' + (o.left.length ? 'Picked up without ' + plural(o.left.length, 'item') : part ? 'Rest picked up' : 'Picked up') + '</button>') + '</div>' : '') + '</article>';
}
function byTime(list, card, now) {
  return [...new Set(list.map(o => o.time))].map(t => {
    const g = list.filter(o => o.time === t), left = g.flatMap(o => o.gone ? [] : o.left), mins = now === null || g[0].at === 9999 ? 99 : g[0].at - now;
    const flag = view === 'pack' && left.length ? mins < 0 ? '<span class="late">Late</span>' : mins <= 30 ? '<span class="soon">Due in ' + mins + ' min</span>' : '' : '';
    return '<section class="n' + Math.min(g.length, 3) + '"><h2>' + (esc(t) || 'No pickup time') + flag + '<small>' + (view === 'pack' ? left.length ? plural(left.reduce((n, x) => n + num(x.qty), 0), 'item') + ' left' : 'All packed' : plural(g.length, 'order')) + '</small></h2><div class="grid">' + g.map(card).join('') + '</div></section>';
  }).join('');
}
function totals(q) {
  const m = new Map();
  orders.forEach(o => o.items.forEach(x => {
    const k = x.item.toLowerCase(), t = m.get(k) || { k, name: x.item, n: 0, p: 0, lines: [] };
    t.n += num(x.qty); if (x.packed || x.picked) t.p += num(x.qty); t.lines.push([x, o]); m.set(k, t);
  }));
  return [...m.values()].filter(t => t.name.toLowerCase().includes(q)).sort((a, b) => a.name.localeCompare(b.name)).map(t => {
    const on = open === t.k, left = t.n - t.p;
    return '<article><button class="top" data-act="open" data-k="' + esc(t.k) + '" aria-expanded="' + on + '"><span><strong>' + esc(t.name) + '</strong><small>' + t.p + ' of ' + t.n + ' packed</small></span>' + (left ? '<span class="pill">' + left + ' left</span>' : '<span class="pill ok">All packed</span>') + '</button><div class="bar"><i style="width:' + (t.n ? t.p / t.n * 100 : 0) + '%"></i></div>' +
      (on ? t.lines.sort((a, b) => at(a[1]) - at(b[1])).map(([x, o], i, l) => item(x, o, '<span>' + (i && l[i - 1][1] === o ? 'Same order' : esc((o.time || 'No time') + ', ' + o.customer)) + '</span>')).join('') : '') + '</article>';
  }).join('');
}
function put(id, html) { if ($(id).last !== html) { $(id).innerHTML = html; $(id).last = html; } }
function draw() {
  if (!rows) return;
  group();
  if (Date.now() - touched > 20000) keep.clear();
  const q = $('q').value.trim().toLowerCase(), digits = q.replace(/\s/g, ''), now = clock();
  const todo = orders.filter(o => !o.gone && o.left.length), waiting = orders.filter(o => !o.gone), check = orders.filter(o => o.check);
  const units = todo.reduce((n, o) => n + o.left.reduce((m, x) => m + num(x.qty), 0), 0);
  put('tabs', [['pack', 'Pack', plural(todo.length, 'order')], ['pickup', 'Pickup', (waiting.length - todo.length) + ' ready'], ['totals', 'Totals', units + ' to pack']].map(t => '<button id="t-' + t[0] + '" data-view="' + t[0] + '" aria-pressed="' + (view === t[0]) + '">' + t[1] + '<small>' + t[2] + '</small></button>').join(''));
  const chips = q || view === 'totals' ? [] : view === 'pack' ? [['todo', 'To pack', todo.length], ['done', 'Packed', waiting.length - todo.length], ...(check.length ? [['check', 'To check', check.length]] : [])] : [['todo', 'Waiting', waiting.length], ['done', 'Picked up', orders.length - waiting.length]];
  put('chips', chips.map(c => '<button id="f-' + c[0] + '" data-filter="' + c[0] + '" aria-pressed="' + (filter === c[0]) + '">' + c[1] + ' ' + c[2] + '</button>').join(''));
  $('foot').textContent = LIVE ? 'Up to date at ' + lastOk + '. Checks for changes every 10 seconds.' : 'Preview with made-up orders, set at 8:40 am. Ticks here are not saved.';
  let html;
  if (view === 'totals') html = '<div class="grid" style="margin-top:16px">' + totals(q) + '</div>';
  else {
    // A search looks through every order, so nobody at the counter is missed because of a filter.
    const list = orders.filter(o => q ? (o.customer + ' ' + o.items.map(x => x.item).join(' ')).toLowerCase().includes(q) || (/^\+?\d+$/.test(digits) && o.phone.replace(/\s/g, '').includes(digits))
      : keep.has(o.k) || (filter === 'check' ? o.check : view === 'pack' ? !o.gone && (filter === 'todo') === !!o.left.length : (filter === 'done') === o.gone));
    html = byTime(list, view === 'pack' ? packCard : pickCard, now) ||
      '<p class="none">' + (q ? 'No orders match.' : !orders.length ? 'No orders yet.' : view === 'pack' ? filter === 'todo' ? 'Everything is packed.' : 'Nothing packed and waiting.' : filter === 'todo' ? 'Every order has been picked up.' : 'No orders picked up yet.') + '</p>';
  }
  $('list').className = view === 'pickup' ? '' : 'packing';
  put('list', html);
}
function change(items, field, value, text) {
  const list = items.map(x => ({ row: x.row, key: x.key, field, value }));
  clearTimeout(undoTimer); $('undo').hidden = !text;
  if (text) {
    undo = list.map(c => ({ ...c, value: !value })); $('undo-text').textContent = text;
    undoTimer = setTimeout(() => { $('undo').hidden = true; }, 8000);
  }
  save(list);
}
document.addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  touched = Date.now();
  if (b.id === 'undo-go') { $('undo').hidden = true; if (undo) save(undo); undo = null; return; }
  if (b.dataset.view || b.dataset.filter) {
    if (b.dataset.view) { view = b.dataset.view; filter = 'todo'; $('q').value = ''; } else filter = b.dataset.filter;
    open = ''; keep.clear(); draw(); scrollTo(0, 0); return;
  }
  const act = b.dataset.act, o = b.dataset.row ? orders.find(o => o.items.some(x => x.row === +b.dataset.row)) : orders[b.dataset.o];
  if (act === 'open') { const k = o ? o.k : b.dataset.k; open = open === k ? '' : k; draw(); return; }
  if (!o) return;
  keep.add(o.k);
  if (act === 'tick') {
    const x = o.items.find(x => x.row === +b.dataset.row);
    if (x.picked) { $('msg').textContent = 'That item has been picked up. Open the order in Pickup to change it.'; return; }
    change([x], 'packed', !x.packed, !x.packed && o.left.length === 1 ? o.customer + ' is packed' : '');
  }
  if (act === 'packall') change(o.left, 'packed', true, o.customer + ' is packed');
  if (act === 'gone') { open = ''; change(o.items.filter(x => !x.picked), 'picked', true, o.customer + ' picked up'); }
  if (act === 'back') change(o.items, 'picked', false, o.customer + ' is back in Waiting');
});
$('q').addEventListener('input', () => { open = ''; draw(); });
document.addEventListener('visibilitychange', () => { if (!document.hidden) refresh(); });
refresh();
if (LIVE) setInterval(() => { if (!document.hidden) refresh(); }, 10000);
}
