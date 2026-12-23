// Correcting an order, adding to it, removing from it, and adding a new one. The half-filled form lives in memory only.
import { amountCell, num, readTime, timeCell } from '@/lib/cells'
import { keyOf, rowCells, saveEdit, type Cells, type NewRow, type Plan, type Row, type RowChange } from '@/lib/google'
import { exclusive, groupOrders, type Order } from '@/lib/orders'

export type DraftItem = { id: number; from: Row | null; qty: string; item: string; notes: string; removed: boolean; checked: boolean }
export type Draft = { order: Order | null; time: string; customer: string; phone: string; paid: string; items: DraftItem[] }

let ids = 0
export const blankItem = (): DraftItem => ({ id: ++ids, from: null, qty: '1', item: '', notes: '', removed: false, checked: false })
export const startDraft = (order: Order | null): Draft => ({
  order, time: order?.time ?? '', customer: order?.items[0].customer ?? '', phone: order?.phone ?? '', paid: order?.paid ?? '',
  items: order ? order.items.map((r) => ({ id: ++ids, from: r, qty: r.qty, item: r.item, notes: r.notes, removed: false, checked: false })) : [blankItem()],
})
const plain = (d: Draft) => JSON.stringify([d.time, d.customer, d.phone, d.paid, d.items.map((i) => [i.from?.row, i.qty, i.item, i.notes, i.removed, i.checked])])
export const isChanged = (d: Draft) => plain(d) !== plain(startDraft(d.order))
/** Lines someone added and left empty don't count. */
export const isBlank = (i: DraftItem) => !i.from && !i.item.trim() && !i.notes.trim()
export const kept = (d: Draft) => d.items.filter((i) => !i.removed && !isBlank(i))
export const goodQty = (q: string) => num(q) > 0
/** A packed item needs packing again when there is more of it, or it became something else. */
export const packAgain = (i: DraftItem) => !!i.from && i.from.packed && !i.from.picked && (num(i.qty) > num(i.from.qty) || i.item.trim().toLowerCase() !== i.from.item.toLowerCase())

const words = (s: string) => s.trim().replace(/\s+/g, ' ')
const amount = (q: string) => { const t = q.trim().replace(',', '.'); return /^\d+(\.\d+)?$/.test(t) ? String(Number(t)) : t }

/** The rows to put back if someone removed them by mistake, exactly as they were. */
export type Removed = NewRow[]

function makePlan(d: Draft, first: Draft, names: Map<string, string>, removed: Removed) {
  const live = kept(d)
  const time = d.time !== first.time ? readTime(d.time) : null
  const customer = words(d.customer) !== words(first.customer) ? words(d.customer) : null
  const phone = words(d.phone) !== words(first.phone) ? words(d.phone) : null
  const paid = d.paid !== first.paid ? d.paid : null
  // The same item keeps one spelling, so it is counted once in Totals.
  const itemName = (s: string) => names.get(words(s).toLowerCase()) ?? words(s)
  const shared = { ...(time !== null && { time }), ...(customer !== null && { customer }), ...(phone !== null && { phone }) }
  const after = (i: DraftItem, r: Row) => ({
    ...r, ...shared,
    ...(i.item !== r.item && { item: words(i.item).toLowerCase() === r.item.toLowerCase() ? words(i.item) : itemName(i.item) }), ...(i.qty !== r.qty && { qty: amount(i.qty) }), ...(i.notes !== r.notes && { notes: words(i.notes) }),
  })
  const base = d.order?.items[0]
  const fresh = live.filter((i) => !i.from).map((i) => {
    const r = { time: base?.time ?? '', customer: base?.customer ?? words(d.customer), phone: d.order?.phone ?? words(d.phone), ...shared, item: itemName(i.item), qty: amount(i.qty), notes: words(i.notes) }
    return { key: keyOf(r), cells: { ...r, time: timeCell(r.time), qty: amountCell(amount(i.qty)), packed: false, picked: false, check: '', paid: d.paid, pickedAt: '', missing: '' as const, paper: d.order?.papers.length === 1 ? d.order.papers[0] : '' } }
  })

  return (rows: Row[]): Plan => {
    removed.length = 0
    // After a dropped connection the last try may have been saved after all. Then there is nothing left to do.
    const wanted = [...live.filter((i) => i.from).map((i) => keyOf(after(i, i.from!))), ...fresh.map((f) => f.key)]
    const gone = d.items.filter((i) => i.from && (i.removed || keyOf(after(i, i.from)) !== i.from.key)).map((i) => i.from!.key)
    const done = () => wanted.every((k) => rows.some((r) => r.key === k)) && !gone.some((k) => !wanted.includes(k) && rows.some((r) => r.key === k))
    const nothing: Plan = { change: [], add: [] }
    if (!d.order) return done() ? nothing : { change: [], add: fresh }

    // Find every row again by its contents, and make sure the order is still the one on this person's screen.
    const now = d.items.filter((i) => i.from).map((i) => {
      const same = rows.filter((r) => r.key === i.from!.key)
      return { i, r: same.find((r) => r.row === i.from!.row) ?? (same.length === 1 ? same[0] : undefined) }
    })
    const order = now[0].r && groupOrders(rows).find((o) => o.items.includes(now[0].r!))
    if (!order || order.items.length !== now.length || !now.every(({ r }) => r && order.items.includes(r)) || new Set(now.map(({ r }) => r)).size !== now.length) {
      if (wanted.length && (fresh.length || gone.length) && done()) return nothing
      throw new Error('LIST_CHANGED')
    }
    if ((order.paid ?? '') !== (d.order.paid ?? '') && (paid !== null || fresh.length)) throw new Error('LIST_CHANGED')

    const change = now.flatMap(({ i, r: found }): RowChange[] => {
      const r = found!
      if (i.removed) {
        const back = { ...r, ...shared }
        removed.push({ row: r.row, key: keyOf(back), cells: { ...rowCells(back), ...(paid !== null && { paid }) } })
        return [{ row: r.row, was: r.key, cells: {} }]
      }
      const next = after(i, r)
      const cells: Partial<Cells> = {}
      if (next.time !== r.time) cells.time = timeCell(next.time)
      if (next.customer !== r.customer) cells.customer = next.customer
      if (next.phone !== r.phone) cells.phone = next.phone
      if (next.item !== r.item) cells.item = next.item
      if (next.qty !== r.qty) cells.qty = amountCell(next.qty)
      if (next.notes !== r.notes) cells.notes = next.notes
      if (i.checked) cells.check = ''
      if (paid !== null) cells.paid = paid
      if (r.packed && !r.picked && packAgain(i)) cells.packed = false
      // What was missing belonged to the old item or quantity.
      if (r.missing && !r.picked && (next.item !== r.item || next.qty !== r.qty)) { cells.missing = ''; cells.packed = false }
      return Object.keys(cells).length ? [{ row: r.row, was: r.key, key: keyOf(next), cells }] : []
    })
    return { change, add: fresh }
  }
}

/** Saves the form. Resolves with whatever was removed, so it can be put back. */
export async function saveDraft(d: Draft, everything: Order[]): Promise<Removed> {
  const names = new Map(everything.flatMap((o) => o.items).map((r) => [r.item.toLowerCase(), r.item]))
  const removed: Removed = []
  const plan = makePlan(d, startDraft(d.order), names, removed)
  await exclusive(() => saveEdit(plan))
  return removed
}
export const putBack = (removed: Removed) => exclusive(() => saveEdit((rows) => ({ change: [], add: removed.filter((a) => !rows.some((r) => r.row === a.row && r.key === a.key)) })))

export function whyNotSaved(e: unknown) {
  const m = (e as Error)?.message ?? ''
  if (/SIGN_IN|NO_ACCESS/.test(m)) return 'You were signed out before this was saved. Tap Save again.'
  if (/LIST_CHANGED/.test(m)) return 'Someone else changed this order while you had it open. Close this, check the order, then edit it again.'
  if (/MIXED/.test(m)) return 'Someone sorted the Google Sheet at the same moment, so nothing was changed. Check the order, then try again.'
  if (/CHECK:/.test(m)) return `The Google Sheet was changed at the same moment, and something may be wrong with the order for ${m.slice(6)}. Check it in the sheet.`
  if (/LAYOUT/.test(m)) return 'A heading or column in the Google Sheet has changed, so nothing was saved. Make this change in the sheet itself.'
  if (/REFUSED/.test(m)) return 'The Google Sheet didn’t accept this, so nothing was saved. That part may be locked, or only allow certain values.'
  if (/FULL/.test(m)) return 'The Google Sheet has no empty rows left, so nothing was saved.'
  return 'This may not have saved. Check the internet connection, then tap Save again.'
}
