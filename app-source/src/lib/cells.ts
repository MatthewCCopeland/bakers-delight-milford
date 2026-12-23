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
