// Google sign-in, and reading and ticking the "Orders" tab through the Sheets API. No screens in here.
import { amountCell, num, oddities, timeCell } from '@/lib/cells'
import { GOOGLE_CLIENT_ID, PICKUP_DAY, TIME_ZONE } from '@/config'

export type Row = {
  row: number
  key: string
  time: string
  customer: string
  phone: string
  item: string
  qty: string
  packed: boolean
  picked: boolean
  notes: string
  check: string
  paid: string | null // what the sheet says, or null when it has no Paid column
  pickedAt: string | null // the same for Picked up at
  missing: number | null // how many ran out and won't be in the order, or null without that column
  odd: string[] // what the sheet says that this app can't use
  paper: string // which picture on the Paper tab this was typed in from
}
export type Field = 'packed' | 'picked' | 'paid' | 'missing'
export type Value = boolean | string | number // true or false for a tick, words for Paid, how many for Missing
export type Change = { row: number; key: string; field: Field; value: Value; at?: string } // at: when it was picked up, saved with that tick

/** What stands between this person and the orders, if anything. */
export type Gate =
  | { kind: 'first'; problem?: string } // never signed in here: show the intro
  | { kind: 'stuck'; problem?: string } // came back from Google without the sheet
  | { kind: 'renew'; problem?: string } // the hour is up
  | { kind: 'choose' } // signed in, but Google won't open the sheet for this account
  | { kind: 'no-link' }
  | { kind: 'other-sheet' } // the link names a different sheet from the one this device uses
  | { kind: 'setup' }
export type Session = { gate: Gate | null; email: string | null; signedIn: boolean; layout: string } // layout: what to put right in the sheet's headings

type TokenResponse = { access_token: string; expires_in: number; error?: string }
type TokenClient = { requestAccessToken: (o: { prompt: string; login_hint?: string }) => void }
declare global {
  interface Window {
    google?: {
      accounts?: {
        oauth2: {
          hasGrantedAllScopes: (r: TokenResponse, scope: string) => boolean
          initTokenClient: (o: {
            client_id: string
            scope: string
            include_granted_scopes: boolean
            callback: (r: TokenResponse) => void
            error_callback: (e: { type: string }) => void
          }) => TokenClient
        }
      }
    }
  }
}

const SCOPE = 'https://www.googleapis.com/auth/drive.file' // only files the person picks, not all their sheets
const FIRST_ROW = 5 // columns: time, customer, phone, item, qty, packed, picked up, notes, needs checking, paid, picked up at. Headings are in the row above.
const TICKS = [5, 6] // Packed and Picked up
const NEEDED = 9 // the first ones. An older sheet can do without the rest.
const HEADINGS = ['pickup time', 'customer', 'phone', 'item', 'qty', 'packed', 'picked up', 'notes', 'needs checking', 'paid', 'picked up at', 'missing', 'paper']
const COLUMN = { time: 'A', customer: 'B', phone: 'C', item: 'D', qty: 'E', packed: 'F', picked: 'G', notes: 'H', check: 'I', paid: 'J', pickedAt: 'K', missing: 'L', paper: 'M' }
const SHEET_ID = /^[\w-]{25,}$/

// Browsers can refuse storage, for example in private tabs. The page still works, it just forgets.
const area = (session: boolean) => (session ? sessionStorage : localStorage)
function load(key: string, session = false) {
  try { return area(session).getItem(key) } catch { return null }
}
function save(key: string, value: string | null, session = false) {
  try {
    if (value === null) area(session).removeItem(key)
    else area(session).setItem(key, value)
  } catch { /* nothing to do */ }
}

// ---- addresses ----
// The staff link is .../#SHEET_ID. It is remembered on this device.
const hash = location.hash.slice(1)
const isAnswer = /(^|&)state=/.test(hash)
const here = location.origin + location.pathname.replace(/index\.html$/, '')
// Google only returns to the main address, so a copy of the app in a folder is handed its answer by the main one.
const [, home, folder] = /^(.*?\/)(next\/)?$/.exec(here) ?? [here, here, undefined]
const back = load('back', true)
export const handingOver = !!(back && isAnswer && !folder && /^[a-z]+\/$/.test(back))
if (handingOver) {
  save('back', null, true)
  location.replace(back + location.hash)
}

const remembered = load('sheet')
// A link must not quietly move a device to someone else's sheet, so a different one has to be confirmed.
const offered = SHEET_ID.test(hash) && remembered && remembered !== hash ? hash : null
const sheetId = SHEET_ID.test(hash) && !offered ? hash : remembered
if (sheetId && !remembered) save('sheet', sheetId)
export function answerOtherSheet(open: boolean) {
  if (open) for (const key of ['token', 'chosen', 'tried', 'went']) save(key, null)
  if (open) save('sheet', offered)
  history.replaceState(null, '', here + '#' + (open ? offered : remembered))
  location.reload()
}

// ---- session ----
type Token = { value: string; until: number }
let token: Token | null = null
let session: Session = { gate: null, email: load('email'), signedIn: false, layout: '' }
const listeners = new Set<() => void>()
export const getSession = () => session
export function onSession(fn: () => void) {
  listeners.add(fn)
  return () => { listeners.delete(fn) }
}
function update(change: Partial<Session>) {
  session = { ...session, ...change }
  listeners.forEach((fn) => fn())
}

// Google's pass lasts an hour. It is kept on this device so closing or reloading the page doesn't mean signing in again.
function readToken() {
  try { token = JSON.parse(load('token') ?? 'null') ?? token } catch { /* keep what we have */ }
}
const valid = () => !!token && token.until > Date.now()
/** The order sheet itself. The ID only ever comes from the link or this device, never from the code. */
export const sheetLink = sheetId ? `https://docs.google.com/spreadsheets/d/${sheetId}/edit` : ''
const chosen = () => !!sheetId && load('chosen') === sheetId
/** What to show someone without a pass from Google. */
const noPass = () => (chosen() ? 'renew' : load('went') === sheetId ? 'stuck' : 'first')
function keepToken(value: string, seconds: number) {
  token = { value, until: Date.now() + (seconds - 60) * 1000 }
  save('token', JSON.stringify(token))
  save('chosen', sheetId)
  save('went', null)
  update({ gate: null, signedIn: true })
  void rememberEmail(value)
}
async function rememberEmail(value: string) {
  try {
    const res = await fetch('https://www.googleapis.com/drive/v3/about?fields=user(emailAddress)', { headers: { Authorization: 'Bearer ' + value } })
    const email = res.ok ? (await res.json()).user?.emailAddress : null
    if (email && token?.value === value) { save('email', email); update({ email }) }
  } catch { /* only means Google may ask which account next time */ }
}
function expire() {
  token = null
  save('token', null)
  const problem = session.gate && 'problem' in session.gate ? session.gate.problem : undefined
  update({ gate: { kind: noPass(), problem }, signedIn: false })
}

// ---- signing in ----
function goToGoogle(options: Record<string, string>) { // leaves this page, and comes back with the answer after the # in the address
  const state = crypto.randomUUID()
  save('state', state, true)
  save('back', folder ?? null, true)
  location.assign('https://accounts.google.com/o/oauth2/v2/auth?' + new URLSearchParams({
    client_id: GOOGLE_CLIENT_ID, redirect_uri: home, response_type: 'token', scope: SCOPE, state, ...options,
  }))
}
export function chooseSheet() {
  save('went', sheetId) // until Google gives a pass, so opening the link again also explains an empty list
  // If Google shows an error after the choice, the choice may still have counted, so the next try skips the choosing.
  save('tried', sheetId)
  // Always asks which account, because Google shows an empty list for one that can't open the sheet.
  goToGoogle({ prompt: 'consent select_account', trigger_onepick: 'true', file_ids: sheetId! })
}
let client: TokenClient | null = null
let asking = false
let autoFailed = false
let waiting: (() => void)[] = []
let signedInAgain = () => {}
export const onSignedIn = (fn: () => void) => { signedInAgain = fn }

// Close to the end of the hour, with nobody using the screen, a trip to Google and back keeps a counter tablet signed in.
// That stops once pickup day is over, so a forgotten screen locks itself.
const pickupDayOver = () => new Intl.DateTimeFormat('en-CA', { timeZone: TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date()) > PICKUP_DAY
let silentFailed = false
export function renewQuietly() {
  if (silentFailed || pickupDayOver() || !chosen() || !token || token.until - Date.now() > 120000) return
  goToGoogle({ prompt: 'none', ...(session.email && { login_hint: session.email }) })
}

export function signIn(auto = false) {
  if (session.gate?.kind === 'choose' || (!chosen() && load('tried') !== sheetId)) { chooseSheet(); return }
  // From here Google's window must open straight from a tap, or phones block it.
  const oauth = window.google?.accounts?.oauth2
  const problem = (text: string) => {
    asking = false
    autoFailed = true
    if (!valid()) update({ gate: { kind: noPass(), problem: text } })
  }
  if (!oauth) { if (!auto) problem('Google sign-in is still loading. Try again in a moment.'); return }
  client ??= oauth.initTokenClient({
    client_id: GOOGLE_CLIENT_ID, scope: SCOPE, include_granted_scopes: false,
    callback: (r) => {
      if (r.error || !oauth.hasGrantedAllScopes(r, SCOPE)) { problem('Google didn’t give this app access to the order sheet. Try again and allow it.'); return }
      asking = autoFailed = false
      keepToken(r.access_token, r.expires_in)
      waiting.splice(0).forEach((go) => go())
      signedInAgain()
    },
    error_callback: (e) => problem(e.type === 'popup_failed_to_open'
      ? 'Your browser blocked the Google window. Allow pop-ups for this page, then try again.'
      : 'Google’s window closed before you finished. Try again.'),
  })
  asking = true
  // Naming the account lets Google skip its account list, so a repeat sign-in opens and closes by itself.
  client.requestAccessToken({ prompt: chosen() ? '' : 'select_account', ...(session.email && { login_hint: session.email }) })
}
export function signOut() {
  for (const key of ['token', 'email', 'chosen']) save(key, null)
  // Someone who picked the sheet before doesn't have to again. Google asks which account, and a new person gets asked to pick it.
  save('tried', sheetId)
  location.reload()
}

// ---- the sheet ----
async function api(path: string, body?: unknown) {
  if (!valid()) throw new Error('SIGN_IN')
  const stop = new AbortController()
  const timer = setTimeout(() => stop.abort(), 20000)
  try {
    const res = await fetch('https://sheets.googleapis.com/v4/spreadsheets/' + sheetId + '/values' + path, {
      method: body ? 'POST' : 'GET', cache: 'no-store', signal: stop.signal,
      headers: { Authorization: 'Bearer ' + token!.value, ...(body ? { 'Content-Type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    })
    if (res.ok) return await res.json()
    const text = await res.text()
    if (res.status === 401) { expire(); throw new Error('SIGN_IN') }
    if (/SERVICE_DISABLED/.test(text)) { update({ gate: { kind: 'setup' } }); throw new Error('NO_ACCESS') }
    // A locked cell refuses the save, which is no reason to take the list away.
    if ((res.status === 403 && !/rate|quota/i.test(text) && !(body && /protected/i.test(text))) || res.status === 404) {
      save('chosen', null)
      save('tried', null)
      update({ gate: { kind: 'choose' } })
      throw new Error('NO_ACCESS')
    }
    if (body && (res.status === 400 || res.status === 403) && !/rate|quota/i.test(text)) throw new Error('REFUSED')
    throw new Error('HTTP ' + res.status)
  } finally { clearTimeout(timer) }
}
/** Everything in a row that says which row it is. Ticks, payment and check notes can change without making it another row. */
export const keyOf = (r: Pick<Row, 'time' | 'customer' | 'phone' | 'item' | 'qty' | 'notes'>) => JSON.stringify([r.time, r.customer, r.phone, r.item, r.qty, r.notes])
const setLayout = (layout: string) => { if (session.layout !== layout) update({ layout }) }
const read = async () => (await readAll()).rows
async function readAll() {
  let data: { values?: unknown[][] }
  try { data = await api('/Orders!A' + (FIRST_ROW - 1) + ':M') } catch (e) {
    if (!/HTTP 400/.test((e as Error).message)) throw e
    setLayout('The app can’t find the “Orders” tab in the Google Sheet. If it was renamed, change its name back to Orders.')
    throw new Error('LAYOUT')
  }
  const [headings = [], ...lines] = data.values ?? []
  const found = HEADINGS.map((name, n) => String(headings[n] ?? '').trim().toLowerCase() === name)
  // A later heading that is blank with nothing under it is a column this sheet never had.
  const wrong = found.flatMap((ok, n) => (ok || (n >= NEEDED && !String(headings[n] ?? '').trim() && !lines.some((v) => String(v[n] ?? '').trim())) ? [] : [n]))
  const elsewhere = wrong.some((n) => headings.some((h) => String(h ?? '').trim().toLowerCase() === HEADINGS[n]))
  const titled = (n: number) => `“${HEADINGS[n][0].toUpperCase() + HEADINGS[n].slice(1)}” in ${String.fromCharCode(65 + n)}${FIRST_ROW - 1}`
  const lost = elsewhere || wrong.length > 4 // the columns or rows have moved, so every detail could be the wrong one
  setLayout(lost ? `The columns or the heading row in the Google Sheet have moved. Put them back so the headings in row ${FIRST_ROW - 1} start with “Pickup time” in A${FIRST_ROW - 1}. Use the sheet itself until then.`
    : wrong.length ? `A heading in the Google Sheet has changed. It should say ${wrong.map(titled).join(', and ')}. Until then, some changes can’t be saved here.` : '')
  if (lost) throw new Error('LAYOUT')
  const [hasPaid, hasPickedAt, hasMissing, hasPaper] = found.slice(NEEDED)
  const all = lines.map((v, i): Row => {
    const c = Array.from({ length: 13 }, (_, n) => String(v[n] ?? ''))
    const r = {
      row: FIRST_ROW + i, key: '', time: c[0].trim(), customer: c[1].trim(), phone: c[2].trim(), item: c[3].trim(), qty: c[4].trim(),
      packed: c[5] === 'TRUE', picked: c[6] === 'TRUE', notes: c[7].trim(), check: c[8].trim(), paid: hasPaid ? c[9].trim() : null, pickedAt: hasPickedAt ? c[10].trim() : null, missing: hasMissing ? num(c[11]) : null, paper: hasPaper ? c[12].trim() : '', odd: [] as string[],
    }
    return { ...r, key: keyOf(r), odd: oddities({ time: r.time, item: r.item, qty: r.qty, packed: c[5].trim(), picked: c[6].trim(), missing: hasMissing ? c[11].trim() : '' }) }
  })
  // Anything written in a row counts, so nothing is dropped. Ticks alone don't, because blank rows have empty tick boxes.
  const isEmpty = (r: Row) => !lines[r.row - FIRST_ROW].some((v, n) => (n < NEEDED || found[n]) && (TICKS.includes(n) ? !/^(true|false)?$/i.test(String(v ?? '').trim()) : String(v ?? '').trim() !== ''))
  const rows = all.filter((r) => !isEmpty(r))
  // Rows with nothing in them: first the ones under the orders, then gaps in between.
  const last = rows.at(-1)?.row ?? 0
  const empty = all.filter(isEmpty).map((r) => r.row)
  return { all, rows, empty: [...empty.filter((n) => n > last), ...empty.filter((n) => n < last)], asExpected: !wrong.length, packed: found[TICKS[0]], picked: found[TICKS[1]], hasPaid, hasPickedAt, hasMissing, hasPaper }
}
async function write(changes: Change[]) {
  const { rows, packed, picked, hasPaid, hasMissing } = await readAll()
  // Never write in a column whose heading has gone, or where another one has taken its place.
  const there = { packed, picked, paid: hasPaid, missing: hasMissing }
  const gone = changes.find((ch) => !there[ch.field])
  if (gone) throw new Error(gone.field === 'packed' || gone.field === 'picked' ? 'LAYOUT' : 'LIST_CHANGED')
  // Find every row by its contents first, so a tick lands correctly even if the sheet was re-sorted.
  const cells = changes.map((ch) => {
    let hit = rows.find((r) => r.row === ch.row && r.key === ch.key)
    if (!hit) {
      const same = rows.filter((r) => r.key === ch.key)
      if (same.length !== 1) throw new Error('LIST_CHANGED')
      hit = same[0]
    }
    const data = [{ range: 'Orders!' + COLUMN[ch.field] + hit.row, values: [[ch.value || (ch.field === 'missing' ? '' : ch.value)]] }]
    if (ch.at !== undefined && hit.pickedAt !== null) data.push({ range: 'Orders!' + COLUMN.pickedAt + hit.row, values: [[ch.at]] })
    return { row: hit.row, key: ch.key, data }
  })
  await api(':batchUpdate', { valueInputOption: 'RAW', data: cells.flatMap((c) => c.data) })
  const fresh = await read()
  if (!cells.every((c) => fresh.some((r) => r.row === c.row && r.key === c.key))) throw new Error('LIST_CHANGED')
  return fresh
}

/** What the sheet stores: numbers for times and amounts, so they still sort and add up there. */
export type Cells = { time: string | number; customer: string; phone: string; item: string; qty: string | number; packed: boolean; picked: boolean; notes: string; check: string; paid: string; pickedAt: string; missing: number | ''; paper: string }
export const rowCells = (r: Row): Cells => ({ time: timeCell(r.time), customer: r.customer, phone: r.phone, item: r.item, qty: amountCell(r.qty), packed: r.packed, picked: r.picked, notes: r.notes, check: r.check, paid: r.paid ?? '', pickedAt: r.pickedAt ?? '', missing: r.missing || '', paper: r.paper })
/** `was` and `key` are the row's key before and after. Without `key` the row is emptied. */
export type RowChange = { row: number; was: string; key?: string; cells: Partial<Cells> }
export type NewRow = { cells: Cells; key: string; row?: number } // row: where it goes if that one is still empty
export type Plan = { change: RowChange[]; add: NewRow[] }

const NOTHING: Cells = { time: '', customer: '', phone: '', item: '', qty: '', packed: false, picked: false, notes: '', check: '', paid: '', pickedAt: '', missing: '', paper: '' }
const SPREAD = 12 // so two phones adding at the same moment rarely start on the same row, without leaving big gaps in the sheet
let watched: { added: NewRow; at: number }[] = []
let unsure = (_text: string) => {}
export const whenUnsure = (fn: (text: string) => void) => { unsure = fn }
/** Rows this phone added in the last minute that a slower phone has written over since. They need adding again. */
export function overwritten(rows: Row[]) {
  const taken = watched.map((w) => ({ ...w, by: takenBy(w.added, rows) })).filter((w) => w.by)
  // Not looked at for a long time, or only the name differs: someone may have corrected it. Adding it again could make a second one.
  const maybe = taken.filter((w) => Date.now() - w.at > 600000 || keyOf({ ...w.by!, customer: '' }) === keyOf({ ...(JSON.parse(w.added.key) as string[]).reduce((o, v, n) => ({ ...o, [KEY[n]]: v }), {} as Row), customer: '' }))
  if (maybe.length) unsure([...new Set(maybe.map((w) => `${w.added.cells.customer} was added here, and that row now says ${w.by!.customer}. Check that both orders are right.`))].join(' '))
  watched = watched.filter((w) => Date.now() - w.at < 60000 && !maybe.some((m) => m.added === w.added)) // an entry is only dropped after it was checked here
  return taken.filter((w) => !maybe.includes(w)).map((w) => ({ ...w.added, row: undefined }))
}
const KEY = ['time', 'customer', 'phone', 'item', 'qty', 'notes'] as const
/** The order that is now in the row this one was added to, when this one is nowhere to be found. */
const takenBy = (a: NewRow, rows: Row[]) => rows.some((r) => r.key === a.key) ? undefined : rows.find((r) => r.row === a.row && (r.customer || r.item) && r.customer !== a.cells.customer)

/**
 * Corrects, empties and adds rows. `plan` gets the sheet as it is now and throws if the order is not what the person was looking at.
 * Rows are never inserted or deleted, because that would move the ones another phone is about to tick.
 * The sheet can't be locked, so afterwards it is read again to see that everything landed where it should.
 */
export async function saveEdit(plan: (rows: Row[]) => Plan) {
  let sheet = await readAll()
  if (!sheet.asExpected) throw new Error('LAYOUT')
  const before = sheet.rows
  const { change, add } = plan(before)
  if (!change.length && !add.length) return before
  const put = (row: number, cells: Partial<Cells>) => (Object.keys(cells) as (keyof Cells)[])
    .filter((name) => name === 'paid' ? sheet.hasPaid : name === 'pickedAt' ? sheet.hasPickedAt : name === 'missing' ? sheet.hasMissing : name === 'paper' ? sheet.hasPaper : true)
    .map((name) => ({ range: 'Orders!' + COLUMN[name] + row, values: [[cells[name]!]] }))
  const send = async (data: ReturnType<typeof put>) => { await api(':batchUpdate', { valueInputOption: 'RAW', data }) }
  const settle = (rows: NewRow[]) => {
    const free = sheet.empty.filter((n) => !rows.some((r) => r.row === n))
    free.splice(0, Math.floor(Math.random() * Math.min(SPREAD, free.length - rows.length + 1)))
    return rows.map((r) => {
      const row = r.row && sheet.empty.includes(r.row) ? r.row : free.shift()
      if (!row) throw new Error('FULL')
      return { ...r, row }
    })
  }
  let added = settle(add)
  await send([...change.flatMap((c) => put(c.row, c.key ? c.cells : NOTHING)), ...added.flatMap((a) => put(a.row, a.cells))])
  for (let tries = 0; ; tries++) {
    // Another phone may have saved at the same moment, from the same picture of the sheet. Give it time to land, then look.
    await new Promise((go) => setTimeout(go, 1500))
    sheet = await readAll()
    if (!sheet.asExpected) throw new Error('LIST_CHANGED')
    if (!tries) {
      const missed = missedRows(change, before, sheet)
      if (missed) {
        if (missed.repair.length) await send(missed.repair.flatMap((x) => put(x.row, x.cells)))
        throw new Error(missed.unsure.length ? 'CHECK:' + missed.unsure.join(', ') : missed.repair.length ? 'MIXED' : 'LIST_CHANGED')
      }
    }
    const missing = added.filter((a) => !sheet.rows.some((r) => r.key === a.key))
    const lost = missing.filter((a) => takenBy(a, sheet.rows))
    if (!lost.length) {
      watched = [...watched.filter((w) => !change.some((c) => c.row === w.added.row)), ...added.map((a) => ({ added: a, at: Date.now() }))]
      // Not there and nobody else's either: someone removed or corrected it already, so adding it again could make a second one.
      if (missing.length) throw new Error('LIST_CHANGED')
      return sheet.rows
    }
    if (tries === 3) throw new Error('LIST_CHANGED')
    const again = settle(lost.map((a) => ({ ...a, row: undefined })))
    added = [...added.filter((a) => !lost.includes(a)), ...again]
    await send(again.flatMap((a) => put(a.row, a.cells)))
  }
}
/**
 * If someone sorted the sheet between reading and writing, a change landed on another customer's row. Works out which one,
 * and what it said before. Null when every change landed on its own row.
 */
function missedRows(change: RowChange[], before: Row[], { all, rows: after }: { all: Row[]; rows: Row[] }) {
  const count = (rows: { key: string }[], key: string) => rows.filter((r) => r.key === key).length
  const same = (r: Row, cells: Partial<Cells>) => { const now = rowCells(r); return (Object.keys(cells) as (keyof Cells)[]).every((n) => now[n] === cells[n] || (n === 'paid' && r.paid === null)) }
  const landed = (c: RowChange) => c.key === c.was
    ? after.some((r) => r.key === c.key && same(r, c.cells))
    : count(after, c.was) <= count(before, c.was) - change.filter((x) => x.was === c.was && x.key !== c.was).length && (!c.key || count(after, c.key) > 0)
  const missed = change.filter((c) => !landed(c))
  if (!missed.length) return null
  const others = before.filter((r) => !change.some((c) => c.was === r.key))
  const gone = others.filter((r) => count(after, r.key) < count(before, r.key))
  const repair: { row: number; cells: Partial<Cells> }[] = []
  const found = new Set<Row>()
  const cleared = missed.filter((c) => !c.key && !after.some((r) => r.row === c.row))
  if (gone.length <= cleared.length) gone.forEach((r, i) => { found.add(r); repair.push({ row: cleared[i].row, cells: rowCells(r) }) }) // the rest were empty anyway
  for (const c of missed.filter((x) => x.key)) {
    const now = all.find((r) => r.row === c.row)
    if (!now || !same(now, c.cells)) continue
    const names = Object.keys(c.cells) as (keyof Cells)[]
    const is = rowCells(now)
    const fits = (r: Cells) => KEY.every((n) => ({ ...r, ...c.cells })[n] === is[n])
    const could = others.filter((r) => fits(rowCells(r)))
    if (could.length !== 1 && !(could.length === 0 && fits(NOTHING))) continue
    if (could.length) found.add(could[0])
    const old = could.length ? rowCells(could[0]) : NOTHING
    repair.push({ row: c.row, cells: Object.fromEntries(names.map((n) => [n, old[n]])) })
  }
  return { repair, unsure: [...new Set(gone.filter((r) => !found.has(r)).map((r) => r.customer || 'the order without a name'))] }
}
/** One picture from the Paper tab, or null when there is none. It is never stored, and only a plain picture is let through. */
export async function getPaper(id: string): Promise<string | null> {
  try {
    const ids = ((await api('/Paper!A1:A')).values ?? []) as unknown[][]
    const at = ids.flatMap((r, i) => (String(r[0] ?? '').trim() === id ? [i + 1] : []))
    if (at.length !== 1) return null
    const [cells = []] = ((await api(`/Paper!A${at[0]}:F${at[0]}`)).values ?? []) as unknown[][]
    const [found, ...parts] = cells.map((c) => String(c).trim())
    const picture = parts.join('')
    // The tab may have been sorted in between, and another customer's picture must never be shown.
    return found === id && /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]+=*$/.test(picture) ? picture : null
  } catch (e) {
    if (/HTTP 400/.test((e as Error).message)) return null // there is no such tab
    throw e
  }
}
export async function getOrders() {
  if (offered) { update({ gate: { kind: 'other-sheet' } }); throw new Error('SIGN_IN') }
  if (!sheetId) { update({ gate: { kind: 'no-link' } }); throw new Error('SIGN_IN') }
  if (!valid()) { expire(); throw new Error('SIGN_IN') }
  const rows = await read()
  if (session.gate?.kind === 'choose' || session.gate?.kind === 'setup') update({ gate: null })
  return rows
}
// A tick made after the hourly sign-in runs out waits, stays on screen, and saves once they sign in again.
export async function saveTicks(changes: Change[]) {
  for (;;) {
    if (!valid()) { expire(); await new Promise<void>((go) => waiting.push(go)) }
    try { return await write(changes) } catch (e) { if ((e as Error).message !== 'SIGN_IN') throw e }
  }
}

// ---- starting up ----
/** Returns false when the page is about to leave for Google, so nothing should be drawn. */
export function start() {
  if (handingOver) return false
  readToken()
  if (isAnswer) {
    const r = new URLSearchParams(hash)
    history.replaceState(null, '', here + (sheetId ? '#' + sheetId : ''))
    if (r.get('state') === load('state', true)) {
      const value = r.get('access_token')
      silentFailed = !value
      if (value) { save('tried', null); keepToken(value, Number(r.get('expires_in'))) }
    }
    save('state', null, true)
  }
  // Opened again after the hour is up: Google can usually renew the sign-in without showing anything.
  // Straight after any answer from Google it never asks again by itself, or a refusal would go round in circles.
  if (chosen() && !valid() && !isAnswer && !offered) {
    goToGoogle({ prompt: 'none', ...(session.email && { login_hint: session.email }) })
    return false
  }
  if (valid()) update({ signedIn: true })
  // Going back from Google can bring this page back exactly as it was left, even after a sign-out in another tab. Start fresh.
  addEventListener('pageshow', (e) => { if (e.persisted) location.reload() })
  addEventListener('storage', (e) => {
    if (e.key === 'token' && e.newValue) readToken() // signed in again in another tab
    // Signed out in another tab: 'chosen' only goes when someone signs out or loses access. Start again with nothing on screen.
    if (e.key === null || (e.key === 'chosen' && !e.newValue)) { token = null; location.reload() }
  })
  // Any button tapped in the last five minutes of the hour, or after it, also renews the sign-in.
  document.addEventListener('click', (e) => {
    const b = (e.target as Element).closest('button,label')
    if (!b || b.closest('[data-no-renew]') || asking || autoFailed || !chosen() || session.gate?.kind === 'choose') return
    if (!token || token.until - Date.now() < 300000) signIn(true)
  }, true)
  return true
}
