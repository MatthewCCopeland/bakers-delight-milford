// Google sign-in, and reading and ticking the "Orders" tab through the Sheets API.
{
const SCOPE = 'https://www.googleapis.com/auth/spreadsheets';
const FIRST_ROW = 5; // columns: time, customer, phone, item, qty, packed, picked up, notes, needs checking
const COLUMN = { packed: 'F', picked: 'G' };
const store = (area, key, value) => { try { return value === undefined ? area.getItem(key) : value === null ? area.removeItem(key) : area.setItem(key, value); } catch (_) { return null; } };

// The staff link is .../#SHEET_ID. It is remembered on this device.
const fromLink = location.hash.slice(1);
if (/^[\w-]{25,}$/.test(fromLink)) store(localStorage, 'sheet', fromLink);
const sheetId = /^[\w-]{25,}$/.test(fromLink) ? fromLink : store(localStorage, 'sheet');

let token = null, waiting = [], client = null;
try { token = JSON.parse(store(sessionStorage, 'token')); } catch (_) {}
const valid = () => token && token.until > Date.now();

const gate = document.createElement('div');
gate.id = 'gate'; gate.hidden = true;
gate.innerHTML = '<p id="gate-text" role="status"></p><button id="gate-go">Sign in with Google</button>';
const css = document.createElement('style');
css.textContent = '#gate{padding:20px 16px;background:var(--card);text-align:center;border-bottom:1px solid var(--line)}#gate[hidden]{display:none}#gate p{max-width:34em;margin:0 auto 14px;font-weight:600}#gate button,#out{min-height:52px;padding:0 24px;border-radius:12px;background:var(--brand);color:#fff;font-weight:700}#gate button[hidden],#out[hidden]{display:none}#out{display:block;min-height:44px;margin:0 auto;background:none;color:var(--link)}';
document.head.append(css);
document.querySelector('.find').after(gate);
const out = document.createElement('button');
out.id = 'out'; out.textContent = 'Sign out on this device'; out.hidden = true;
document.getElementById('foot').after(out);
out.addEventListener('click', () => { store(sessionStorage, 'token', null); location.reload(); });

let pick = false; // ask Google to show the account list
function ask(text, choose, noButton) {
  pick = !!choose;
  gate.querySelector('p').textContent = text;
  gate.querySelector('button').textContent = choose ? 'Use another account' : 'Sign in with Google';
  gate.querySelector('button').hidden = !!noButton;
  gate.hidden = false;
}
gate.querySelector('button').addEventListener('click', () => {
  // This must open Google's window straight from the tap, or phones block it.
  if (!window.google || !google.accounts) { ask('Google sign-in is still loading. Try again in a moment.'); return; }
  client = client || google.accounts.oauth2.initTokenClient({
    client_id: window.GOOGLE_CLIENT_ID, scope: SCOPE,
    callback: r => {
      if (r.error || !google.accounts.oauth2.hasGrantedAllScopes(r, SCOPE)) { ask('Google needs you to tick the Google Sheets box, so this page can show and tick orders.'); return; }
      token = { value: r.access_token, until: Date.now() + (r.expires_in - 60) * 1000 };
      store(sessionStorage, 'token', JSON.stringify(token));
      gate.hidden = true; out.hidden = false;
      waiting.splice(0).forEach(go => go());
      document.dispatchEvent(new Event('visibilitychange')); // load the list now
    },
    error_callback: e => ask(e.type === 'popup_failed_to_open' ? 'Your browser blocked the Google window. Allow pop-ups for this page, then try again.' : 'Sign-in was closed before it finished. If Google said access is blocked, ask whoever runs the order list to add your email address as a test user.'),
  });
  client.requestAccessToken({ prompt: pick ? 'select_account' : '' });
});

async function api(path, body) {
  if (!valid()) throw new Error('SIGN_IN');
  const stop = new AbortController(), timer = setTimeout(() => stop.abort(), 20000);
  try {
    const res = await fetch('https://sheets.googleapis.com/v4/spreadsheets/' + sheetId + '/values' + path, {
      method: body ? 'POST' : 'GET', cache: 'no-store', signal: stop.signal,
      headers: { Authorization: 'Bearer ' + token.value, ...(body && { 'Content-Type': 'application/json' }) },
      body: body && JSON.stringify(body),
    });
    if (res.ok) return await res.json();
    const text = await res.text();
    if (res.status === 401) { expire(); throw new Error('SIGN_IN'); }
    if (/SERVICE_DISABLED/.test(text)) { ask('Setup isn’t finished: the Google Sheets API is not switched on.', false, true); throw new Error('SETUP'); }
    if (res.status === 403 && !/rate|quota/i.test(text) || res.status === 404) {
      ask('Signed in, but this account can’t open the order list.', true); throw new Error('NO permission');
    }
    throw new Error('HTTP ' + res.status);
  } finally { clearTimeout(timer); }
}
function expire() {
  token = null; store(sessionStorage, 'token', null);
  ask('Sign in with the Google account the order list was shared with.');
}
const rowKey = c => JSON.stringify([0, 1, 2, 3, 4, 7].map(i => c[i].trim()));
async function read() {
  const data = await api('/Orders!A' + FIRST_ROW + ':I');
  return (data.values || []).map((v, i) => {
    const c = Array.from({ length: 9 }, (_, n) => String(v[n] === undefined ? '' : v[n]));
    return { row: FIRST_ROW + i, key: rowKey(c), time: c[0].trim(), customer: c[1].trim(), phone: c[2].trim(), item: c[3].trim(), qty: c[4].trim(),
      packed: c[5] === 'TRUE', picked: c[6] === 'TRUE', notes: c[7].trim(), check: c[8].trim() };
  }).filter(r => r.customer || r.item);
}
async function write(changes) {
  const rows = await read();
  // Find every row by its contents first, so a tick lands correctly even if the sheet was re-sorted.
  const cells = changes.map(ch => {
    let hit = rows.find(r => r.row === ch.row && r.key === ch.key);
    if (!hit) {
      const same = rows.filter(r => r.key === ch.key);
      if (same.length !== 1) throw new Error('LIST_CHANGED');
      hit = same[0];
    }
    return { row: hit.row, key: ch.key, range: 'Orders!' + COLUMN[ch.field] + hit.row, values: [[ch.value === true]] };
  });
  await api(':batchUpdate', { valueInputOption: 'RAW', data: cells.map(c => ({ range: c.range, values: c.values })) });
  const fresh = await read();
  if (!cells.every(c => fresh.some(r => r.row === c.row && r.key === c.key))) throw new Error('LIST_CHANGED');
  return fresh;
}
window.sheetBackend = {
  getOrders: async () => {
    if (!sheetId) { ask('Open the full link you were sent, so this page knows which list to show.', false, true); throw new Error('SIGN_IN'); }
    if (!valid()) { expire(); throw new Error('SIGN_IN'); }
    out.hidden = false;
    return read();
  },
  // A tick made after the hourly sign-in runs out waits, stays on screen, and saves once they sign in again.
  saveTicks: async changes => {
    for (;;) {
      if (!valid()) { expire(); await new Promise(go => waiting.push(go)); }
      try { return await write(changes); } catch (e) { if (e.message !== 'SIGN_IN') throw e; }
    }
  },
};
}
