// Turns the sheet's rows into orders, and keeps the list on screen in step with the sheet.
import { minutes } from '@/lib/cells'
import { PICKUP_DAY, TIME_ZONE } from '@/config'
import { getOrders, overwritten, saveEdit, onSignedIn, renewQuietly, saveTicks, getSession, onSession, type Change, type Field, type Row, type Value } from '@/lib/google'

export type Order = {
  k: string
  time: string
  at: number
  customer: string
  phone: string
  items: Row[]
  left: Row[] // not packed yet
  gone: boolean // everything picked up
  check: boolean // someone needs to check the handwriting
  paid: string | null // Paid, Unpaid, anything else the sheet says, '' when nobody wrote it down, or null without a Paid column
  papers: string[] // pictures of the handwriting
  pickedAt: string // the latest time anything in it was picked up, '' when not known
}
/** Where an order is. It is always in exactly one place. */
export type Stage = 'pack' | 'ready' | 'gone'
export const STAGES: Record<Stage, string> = { pack: 'To pack', ready: 'Ready', gone: 'Picked up' }
export const stageOf = (o: Order): Stage => (o.gone ? 'gone' : o.left.length ? 'pack' : 'ready')

export type Total = { k: string; name: string; all: number; ready: number; gone: number; missing: number; lines: { row: Row; order: Order }[] }

// Some orders only say roughly when. They sort at the early end of what the words can mean, so they are packed in time.
const ROUGHLY: [RegExp, number][] = [[/mid.?morning/, 9 * 60], [/morning/, 7 * 60], [/after.?noon/, 12 * 60], [/mid.?day|noon|lunch/, 11 * 60 + 30], [/evening|close|closing/, 15 * 60], [/open/, 0]]
export function sortTime(t: string) {
  const exact = minutes(t)
  if (exact !== 9999) return exact
  const text = t.toLowerCase()
  const about = /(\d{1,2})(?:[:.](\d{2}))?\s*([ap]m)?/.exec(text) // "after 10am", "10-11", "around 2"
  if (about) return minutes(`${about[1]}:${about[2] ?? '00'} ${about[3] ?? (+about[1] < 6 || +about[1] === 12 ? 'pm' : 'am')}`)
  return ROUGHLY.find(([words]) => words.test(text))?.[1] ?? 9999
}
export const num = (q: string) => parseFloat(q) || 0
export const plural = (n: number, w: string) => n + ' ' + w + (n === 1 ? '' : 's')
/** How many of an item ran out. */
export const short = (r: Row) => Math.max(0, Math.min(r.missing ?? 0, num(r.qty)))
/** How many there are to pack, which leaves out what ran out. */
export const units = (rows: Row[]) => rows.reduce((n, r) => n + num(r.qty) - short(r), 0)

/** Minutes since midnight on the pickup day, or null on any other day. */
export function clock() {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date())
  const p = Object.fromEntries(parts.map((x) => [x.type, x.value]))
  return `${p.year}-${p.month}-${p.day}` === PICKUP_DAY ? +p.hour * 60 + +p.minute : null
}

/** One answer for the whole order. It only counts as paid when every row says so. */
function payment(items: Row[]) {
  if (items.some((x) => x.paid === null)) return null
  const said = items.map((x) => x.paid!)
  const is = (word: string) => (x: string) => x.toLowerCase() === word
  if (said.some(is('unpaid'))) return 'Unpaid'
  if (said.every(is('paid'))) return 'Paid'
  return said.find((x) => x && !is('paid')(x)) ?? ''
}

export function groupOrders(rows: Row[]): Order[] {
  const who = (r: Row) => JSON.stringify([r.time, r.customer.toLowerCase().replace(/\s+/g, ' ')])
  const digits = (r: Row) => r.phone.replace(/\D/g, '')
  const phones = new Map<string, Set<string>>()
  rows.forEach((r) => { if (digits(r)) phones.set(who(r), (phones.get(who(r)) ?? new Set()).add(digits(r))) })
  const map = new Map<string, Order>()
  rows.forEach((r) => {
    // A phone number written on only some of an order's rows must not split it into two cards.
    const known = phones.get(who(r))
    const k = who(r) + (digits(r) || (r.customer && known?.size === 1 ? [...known][0] : ''))
    const o = map.get(k) ?? { k, time: r.time, at: sortTime(r.time), customer: r.customer || 'No name', phone: '', items: [], left: [], gone: false, check: false, paid: null, papers: [], pickedAt: '' }
    o.items.push(r)
    o.phone ||= r.phone
    map.set(k, o)
  })
  const orders = [...map.values()].sort((a, b) => a.at - b.at || a.time.localeCompare(b.time) || a.customer.localeCompare(b.customer))
  orders.forEach((o) => {
    o.left = o.items.filter((x) => !x.packed && !x.picked)
    o.gone = o.items.every((x) => x.picked)
    o.check = o.items.some((x) => x.check)
    o.paid = payment(o.items)
    o.papers = [...new Set(o.items.map((x) => x.paper).filter(Boolean))]
    o.pickedAt = o.items.filter((x) => x.picked && x.pickedAt).map((x) => x.pickedAt!).sort((a, b) => minutes(a) - minutes(b)).at(-1) ?? ''
  })
  return orders
}

export function totalUp(orders: Order[]): Total[] {
  const map = new Map<string, Total>()
  orders.forEach((order) => order.items.forEach((row) => {
    const k = row.item.toLowerCase()
    const t = map.get(k) ?? { k, name: row.item, all: 0, ready: 0, gone: 0, missing: 0, lines: [] }
    t.all += num(row.qty)
    t.missing += short(row)
    if (row.picked) t.gone += units([row])
    else if (row.packed) t.ready += units([row])
    t.lines.push({ row, order })
    map.set(k, t)
  }))
  return [...map.values()].sort((a, b) => a.name.localeCompare(b.name))
}

export function matches(o: Order, q: string) {
  const digits = q.replace(/\s/g, '')
  return (o.customer + ' ' + o.items.map((x) => x.item).join(' ')).toLowerCase().includes(q)
    || (/^\+?\d+$/.test(digits) && o.phone.replace(/\s/g, '').includes(digits))
}

// ---- the live list ----
export type List = { orders: Order[] | null; message: string; upToDate: string }
let list: List = { orders: null, message: '', upToDate: '' }
let rows: Row[] | null = null
let busy = false
let loading = false
let stamp = 0
const queue: Change[][] = []
const listeners = new Set<() => void>()
export const getList = () => list
export function onList(fn: () => void) {
  listeners.add(fn)
  return () => { listeners.delete(fn) }
}
function publish(change: Partial<List> = {}) {
  // Ticks that are not saved yet stay on screen over whatever the sheet last said.
  const shown = rows?.map((r) => {
    const o = { ...r }
    queue.flat().forEach((c) => { if (c.row === r.row && c.key === r.key) Object.assign(o, { [c.field]: c.value }, c.at !== undefined && r.pickedAt !== null && { pickedAt: c.at }) })
    return o
  })
  list = { ...list, ...change, orders: shown ? groupOrders(shown) : null }
  listeners.forEach((fn) => fn())
}
function accept(fresh: Row[]) {
  rows = fresh
  return { upToDate: new Date().toLocaleTimeString('en-NZ', { hour: 'numeric', minute: '2-digit' }) }
}
function explain(e: unknown) {
  const m = (e as Error)?.message ?? ''
  if (/SIGN_IN|NO_ACCESS/.test(m)) return '' // the sign-in panel says what to do
  if (/LIST_CHANGED/.test(m)) return 'The sheet was changed by someone else. The list is now up to date, so please tick that again.'
  return 'Can’t reach the order list. Check the internet connection.'
}
export async function refresh() {
  if (busy || loading) return
  loading = true
  const mine = stamp
  try {
    const fresh = await getOrders()
    if (mine === stamp && !busy) publish({ ...accept(fresh), ...(Date.now() > readBy && { message: '' }) })
    const lost = overwritten(fresh)
    if (lost.length && !busy) { loading = false; await exclusive(() => saveEdit(() => ({ change: [], add: lost }))); return }
    if (!busy && !editing && Date.now() - lastTouch > 20000) renewQuietly()
  } catch (e) {
    const text = explain(e)
    // No longer shared, or the hour is up: take names and numbers off the screen until someone signs in. Unsaved ticks stay queued.
    if (/NO_ACCESS|SIGN_IN/.test((e as Error).message)) rows = null
    publish({ message: text && rows ? text + ' Showing the list from ' + list.upToDate + '.' : text })
  }
  loading = false
}
let lastTouch = Date.now()
let readBy = 0
// Renewing leaves the page for a moment, which would lose a half-filled form.
let editing = false
export const setEditing = (on: boolean) => { editing = on }
let onFailed = () => {}
export const whenSaveFails = (fn: () => void) => { onFailed = fn }
/** The time at the bakery, written like the pickup times in the sheet: 9:42 am. */
const timeNow = () => new Date().toLocaleTimeString('en-NZ', { timeZone: TIME_ZONE, hour: 'numeric', minute: '2-digit', hour12: true }).replace(/\s/g, ' ').toLowerCase() // iPhones say PM

export type Step = [rows: Row[], field: Field, value: Value]
/** Everything in one call is saved together, or not at all. With `undo`, each row goes back to what it said before. */
export function tick(steps: Step[], undo = false) {
  stamp++
  queue.push(steps.flatMap(([rows, field, value]) => rows.map((x): Change => ({
    row: x.row, key: x.key, field, value: undo ? x[field] ?? '' : value,
    ...(field === 'picked' && { at: undo ? x.pickedAt ?? '' : value ? timeNow() : '' }),
  }))))
  publish()
  void pump()
}
async function pump() {
  if (busy) return
  busy = true
  while (queue.length) {
    try {
      const fresh = await saveTicks(queue[0])
      queue.shift()
      publish({ ...accept(fresh), message: '' })
    } catch (e) {
      // Drop everything waiting: a later tick may depend on the one that failed.
      queue.length = 0
      onFailed()
      const m = (e as Error).message
      let time = {}
      readBy = Date.now() + 15000 // the next look at the sheet must not wipe this away unread
      if (m === 'NO_ACCESS') rows = null
      else try { time = accept(await getOrders()) } catch { /* keep the last list */ }
      publish({ ...time, message: m === 'LIST_CHANGED' ? explain(e) : 'That tick may not have saved. ' + explain(e) })
    }
  }
  busy = false
}
/** Runs a bigger change on its own: after the ticks that are waiting, and with no refresh in between. */
export async function exclusive(work: () => Promise<Row[]>) {
  while (busy) await new Promise((go) => setTimeout(go, 100))
  busy = true
  stamp++
  try {
    publish({ ...accept(await work()), message: '' })
  } catch (e) {
    if ((e as Error).message === 'NO_ACCESS') { rows = null; publish() }
    throw e
  } finally {
    busy = false
    if (queue.length) void pump()
    else void refresh()
  }
}
export function startList() {
  onSignedIn(() => void refresh())
  onSession(() => { if (rows && !getSession().signedIn) { rows = null; publish() } })
  for (const type of ['pointerdown', 'keydown', 'scroll']) addEventListener(type, () => { lastTouch = Date.now() }, { passive: true })
  document.addEventListener('visibilitychange', () => { if (!document.hidden) void refresh() })
  setInterval(() => { if (!document.hidden) void refresh() }, 10000)
  void refresh()
}
