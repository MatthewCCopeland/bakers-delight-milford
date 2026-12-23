// Google sign-in, and reading and ticking the "Orders" tab through the Sheets API.
{
const FIRST_ROW = 5; // columns: time, customer, phone, item, qty, packed, picked up, notes, needs checking
const COLUMN = { packed: 'F', picked: 'G' };
const store = (area, key, value) => { try { return value === undefined ? area.getItem(key) : value === null ? area.removeItem(key) : area.setItem(key, value); } catch (_) { return null; } };

// The staff link is .../#SHEET_ID. It is remembered on this device.
const fromLink = location.hash.slice(1);
// Google only returns to the main address, so a sign-in started on another version of the page is handed back to it.
const back = store(sessionStorage, 'back');
if (back && /(^|&)state=/.test(fromLink) && /^[a-z]+\/$/.test(back)) { store(sessionStorage, 'back', null); location.replace(back + location.hash); }
if (/^[\w-]{25,}$/.test(fromLink)) store(localStorage, 'sheet', fromLink);
const sheetId = /^[\w-]{25,}$/.test(fromLink) ? fromLink : store(localStorage, 'sheet');

// Two ways to sign in. The first asks Google for all of a person's sheets. The second ("one sheet") only asks for the order
// list, which they choose once on Google's own screen. ?new turns the second on for this device, and ?old turns it off.
const wanted = /^\?(new|old)$/.exec(location.search);
if (wanted && store(localStorage, 'way') !== wanted[1]) { store(localStorage, 'way', wanted[1]); store(localStorage, 'token', null); store(localStorage, 'chosen', null); }
const ONE = (store(localStorage, 'way') || window.SIGN_IN_WAY) === 'new';
const SCOPE = 'https://www.googleapis.com/auth/' + (ONE ? 'drive.file' : 'spreadsheets');
const chosen = () => store(localStorage, 'chosen') === sheetId;
const HOME = location.origin + location.pathname.replace(/index\.html$/, '');
function goToGoogle(options) { // leaves this page, and comes back with the answer after the # in the address
  const state = crypto.randomUUID();
  store(sessionStorage, 'state', state);
  location.assign('https://accounts.google.com/o/oauth2/v2/auth?' + new URLSearchParams({ client_id: window.GOOGLE_CLIENT_ID, redirect_uri: HOME, response_type: 'token', scope: SCOPE, state, ...options }));
}
const chooseSheet = other => {
  // If Google shows an error after the choice, the choice may still have counted, so the next try skips the choosing.
  store(localStorage, 'tried', sheetId);
  goToGoogle({ prompt: other ? 'consent select_account' : 'consent', trigger_onepick: 'true', file_ids: sheetId });
};
let answer = null;
if (/(^|&)state=/.test(fromLink)) {
  const r = new URLSearchParams(fromLink);
  history.replaceState(null, '', HOME + (sheetId ? '#' + sheetId : ''));
  if (ONE && r.get('state') === store(sessionStorage, 'state')) answer = r;
  store(sessionStorage, 'state', null);
}

// Google's pass lasts an hour. It is kept on this device so closing or reloading the page doesn't mean signing in again.
let token = null, waiting = [], client = null, asking = false, autoFailed = false;
const readToken = () => { try { token = JSON.parse(store(localStorage, 'token')) || token; } catch (_) {} };
readToken();
let fresh = false;
if (answer && answer.get('access_token')) {
  token = { value: answer.get('access_token'), until: Date.now() + (answer.get('expires_in') - 60) * 1000 };
  store(localStorage, 'token', JSON.stringify(token)); store(localStorage, 'chosen', sheetId); store(localStorage, 'tried', null); fresh = true;
}
addEventListener('storage', e => { if (e.key === 'token' && e.newValue) readToken(); }); // signed in again in another tab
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
out.insertAdjacentHTML('afterend', '<p style="margin:0;text-align:center"><a class="call" style="display:inline-flex;border:0;color:var(--dim);font-size:15px" href="about.html">About and privacy</a></p>');
out.addEventListener('click', () => { store(localStorage, 'token', null); store(localStorage, 'email', null); store(localStorage, 'chosen', null); store(localStorage, 'tried', null); location.reload(); });
const showOut = () => { const email = store(localStorage, 'email'); out.textContent = 'Sign out on this device' + (email ? ' (' + email + ')' : ''); out.hidden = false; };

let pick = false; // ask Google to show the account list
function ask(text, choose, noButton, label) {
  pick = !!choose;
  gate.querySelector('p').textContent = text;
  gate.querySelector('button').textContent = label || (choose ? 'Use another account' : 'Sign in with Google');
  gate.querySelector('button').hidden = !!noButton;
  gate.hidden = false;
}
function signIn(auto) {
  if (ONE && (pick || !chosen() && store(localStorage, 'tried') !== sheetId)) { chooseSheet(pick); return; }
  // This must open Google's window straight from a tap, or phones block it.
  if (!window.google || !google.accounts) { if (!auto) ask('Google sign-in is still loading. Try again in a moment.'); return; }
  const problem = text => { asking = false; autoFailed = true; if (!valid()) ask(text); };
  client = client || google.accounts.oauth2.initTokenClient({
    client_id: window.GOOGLE_CLIENT_ID, scope: ONE ? SCOPE : 'email ' + SCOPE, include_granted_scopes: !ONE,
    callback: r => {
      if (r.error || !google.accounts.oauth2.hasGrantedAllScopes(r, SCOPE)) { problem('Google needs you to tick the Google Sheets box, so this page can show and tick orders.'); return; }
      asking = autoFailed = false;
      token = { value: r.access_token, until: Date.now() + (r.expires_in - 60) * 1000 };
      store(localStorage, 'token', JSON.stringify(token));
      gate.hidden = true; showOut(); remember(token.value);
      if (ONE) store(localStorage, 'chosen', sheetId);
      waiting.splice(0).forEach(go => go());
      document.dispatchEvent(new Event('visibilitychange')); // load the list now
    },
    error_callback: e => problem(e.type === 'popup_failed_to_open' ? 'Your browser blocked the Google window. Allow pop-ups for this page, then try again.' : 'Sign-in was closed before it finished. If Google said access is blocked, ask whoever runs the order list to add your email address as a test user.'),
  });
  const email = store(localStorage, 'email');
  asking = true;
  // Naming the account lets Google skip its account list, so a repeat sign-in opens and closes by itself.
  client.requestAccessToken(pick ? { prompt: 'select_account' } : { prompt: '', ...(email && { login_hint: email }) });
}
gate.querySelector('button').addEventListener('click', () => signIn(false));
// Once someone has signed in here, any button they tap in the last five minutes of the hour, or after it, also renews the sign-in.
document.addEventListener('click', e => {
  const b = e.target.closest('button');
  if (!b || b === out || gate.contains(b) || asking || autoFailed || pick || !sheetId || !(ONE ? chosen() : store(localStorage, 'email'))) return;
  if (!token || token.until - Date.now() < 300000) signIn(true);
}, true);
async function remember(value) {
  try {
    const res = await fetch('https://www.googleapis.com/' + (ONE ? 'drive/v3/about?fields=user(emailAddress)' : 'oauth2/v3/userinfo'), { headers: { Authorization: 'Bearer ' + value } });
    const who = res.ok ? await res.json() : {}, email = ONE ? who.user && who.user.emailAddress : who.email;
    if (email && token && token.value === value) { store(localStorage, 'email', email); showOut(); }
  } catch (_) {} // only means Google may ask which account next time
}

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
      if (ONE) { store(localStorage, 'chosen', null); store(localStorage, 'tried', null); ask('Choose the order list once, so this page can open it. If Google doesn’t list it, ask for the sheet to be shared with this Google account.', true, false, 'Choose the order list'); throw new Error('NO permission'); }
      ask('Signed in, but this account can’t open the order list.', true); throw new Error('NO permission');
    }
    throw new Error('HTTP ' + res.status);
  } finally { clearTimeout(timer); }
}
function expire() {
  token = null; store(localStorage, 'token', null);
  if (ONE ? chosen() : store(localStorage, 'email')) ask('Google needs a quick sign-in every hour. Any ticks you make are kept and saved after it.', false, false, 'Carry on');
  else if (ONE) ask('Use the Google account the order list was shared with. The first time, Google calls this app ' + location.host + '. Tap Continue, then tap the Bakers Delight sheet and confirm.');
  else ask('Sign in with the Google account the order list was shared with.');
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
if (fresh) remember(token.value);
// Opened again after the hour is up: Google can usually renew the sign-in without showing anything.
else if (ONE && sheetId && chosen() && !valid() && !answer) goToGoogle({ prompt: 'none', ...(store(localStorage, 'email') && { login_hint: store(localStorage, 'email') }) });
window.sheetBackend = {
  getOrders: async () => {
    if (!sheetId) { ask('Open the full link you were sent, so this page knows which list to show.', false, true); throw new Error('SIGN_IN'); }
    if (!valid()) { expire(); throw new Error('SIGN_IN'); }
    showOut();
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
