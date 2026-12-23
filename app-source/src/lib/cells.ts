// How times and amounts are read from the sheet, and written so that they read back exactly the same.
export function minutes(t: string) {
  const m = /^(\d{1,2})(?:[:.](\d{2}))?(?::\d{2})?\s*([ap])?\.?m?\.?$/i.exec(t)
  if (!m) return 9999
  const p = (m[3] ?? '').toLowerCase()
  let h = +m[1]
  if (p === 'p' && h < 12) h += 12
  if (p === 'a' && h === 12) h = 0
  return h * 60 + +(m[2] ?? 0)
}
const asShown = (m: number) => `${Math.floor(m / 60) % 12 || 12}:${String(m % 60).padStart(2, '0')} ${m < 720 ? 'am' : 'pm'}`
/** What someone typed as a pickup time: 9.30, 930, 2pm, or words such as Morning, which stay as they are. */
export function readTime(typed: string) {
  const t = typed.trim().replace(/\s+/g, ' ').replace(/^(\d{1,2})(\d{2})(?!\d)/, '$1:$2')
  const m = minutes(t)
  if (m >= 1440) return typed.trim().replace(/\s+/g, ' ')
  return asShown(m < 360 && !/[ap]/i.test(t) ? m + 720 : m) // nobody picks up at 2 in the night
}
/** A number, so the sheet can sort it. Only when the sheet will show the same text again, or the row could not be found afterwards. */
export const timeCell = (text: string) => { const m = minutes(text); return m < 1440 && asShown(m) === text ? m / 1440 : text }
export const amountCell = (text: string) => (String(Number(text)) === text ? Number(text) : text)

/** An amount the app can count with, or 0 for anything else, such as "2 dozen". */
export const num = (q: string) => (/^\d+([.,]\d+)?$/.test(q.trim()) ? Number(q.trim().replace(',', '.')) : 0)

// Some orders only say roughly when. They sort at the early end of what the words can mean, so they are packed in time.
const ROUGHLY: [RegExp, number][] = [[/mid.?morning/, 9 * 60], [/morning/, 7 * 60], [/after.?noon/, 12 * 60], [/mid.?day|noon|lunch/, 11 * 60 + 30], [/evening|clos/, 15 * 60], [/open/, 0]]
/** Minutes since midnight to sort by, or 9999 when it can't be read as a time of day. */
export function sortTime(t: string) {
  const exact = minutes(readTime(t))
  if (exact !== 9999) return exact < 1440 ? exact : 9999
  const text = t.toLowerCase()
  const about = /\d{3}|\//.test(text) ? null : /(\d{1,2})(?:[:.](\d{1,2}))?\s*([ap]m)?/.exec(text) // "after 10am", "10-11", "around 2", but not a date
  if (about) {
    const m = minutes(`${about[1]}:${(about[2] ?? '').padEnd(2, '0')} ${about[3] ?? (+about[1] < 6 || +about[1] === 12 ? 'pm' : 'am')}`)
    return m < 1440 ? m : 9999
  }
  return ROUGHLY.find(([words]) => words.test(text))?.[1] ?? 9999
}
/** A time of day, or words that say roughly when. A clock time in the night means something else was typed, such as 930 in the sheet. */
export const goodTime = (t: string) => sortTime(t) !== 9999 && !(minutes(t) < 300 && /a/i.test(t))

/** What someone typed straight into the sheet that this app can't use, in words for the card. Blank times and names show as such already. */
export function oddities({ time, item, qty, packed, picked, missing }: Record<'time' | 'item' | 'qty' | 'packed' | 'picked' | 'missing', string>) {
  const tick = (v: string) => /^(true|false)?$/i.test(v)
  return [
    time && !goodTime(time) && `the pickup time says “${time}”`,
    !item && 'no item is written',
    !num(qty) && (qty ? `the quantity says “${qty}”, so it isn’t counted in Totals` : 'no quantity is written, so it isn’t counted in Totals'),
    !tick(packed) && `the Packed box says “${packed}”`,
    !tick(picked) && `the Picked up box says “${picked}”`,
    missing && !/^\d+([.,]\d+)?$/.test(missing) && `the Missing box says “${missing}”`,
  ].filter((x): x is string => !!x)
}
