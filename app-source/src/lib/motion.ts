// Shows where a finished order goes: its card shrinks to an icon, which flies to the place the order can be found next.
// It uses the browser's own animations. People who ask their phone for less motion only get the highlight at the end.
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches
const EASE_OUT = 'cubic-bezier(0.23, 1, 0.32, 1)'
const EASE_IN_OUT = 'cubic-bezier(0.77, 0, 0.175, 1)'
const SIZE = 44

/** A short highlight that says "it's here now". */
export function highlight(to: Element | null) {
  if (!to) return
  to.animate([{ boxShadow: '0 0 0 2px var(--brand)' }, { boxShadow: '0 0 0 2px transparent' }], { duration: 900, easing: 'ease-out' })
  if (!calm()) to.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.08)' }, { transform: 'scale(1)' }], { duration: 250, easing: EASE_OUT })
}

/** Resolves when the icon has landed. Call it while the card is still in the page. */
export async function fly(card: Element | null, to: Element | null, icon: Element | null, delay = 0) {
  const from = card?.getBoundingClientRect(), end = to?.getBoundingClientRect()
  if (calm() || !card || !from || !end || !icon || from.bottom < 0 || from.top > innerHeight) return
  const x = from.left + from.width / 2, y = Math.min(Math.max(from.top + from.height / 2, SIZE), innerHeight - SIZE)
  const dx = end.left + end.width / 2 - x, dy = Math.max(end.top + end.height / 2, SIZE / 2) - y

  const ghost = card.cloneNode(true) as HTMLElement
  ghost.removeAttribute('data-order')
  Object.assign(ghost.style, { position: 'fixed', left: from.left + 'px', top: from.top + 'px', width: from.width + 'px', height: from.height + 'px', margin: '0' })
  const across = document.createElement('div'), dot = document.createElement('div')
  Object.assign(across.style, { position: 'fixed', left: x - SIZE / 2 + 'px', top: y - SIZE / 2 + 'px' })
  dot.className = 'grid size-11 place-items-center rounded-full bg-primary text-primary-foreground shadow-md [&_svg]:size-5'
  dot.append(icon.cloneNode(true))
  across.append(dot)
  const layer = document.createElement('div')
  layer.className = 'pointer-events-none fixed inset-0 overflow-hidden'
  layer.style.zIndex = '2147483647' // over the Undo message, which sits right in the way
  layer.inert = true
  layer.append(ghost, across)
  document.body.append(layer)
  try {
    const shrink = { delay, duration: 200, easing: EASE_OUT, fill: 'both' } as const
    const move = { delay: delay + 140, duration: 420, fill: 'both' } as const
    ghost.animate([{ transform: 'none', opacity: 1 }, { transform: `scale(${SIZE / from.width}, ${SIZE / from.height})`, opacity: 0 }], shrink)
    dot.animate([{ opacity: 0 }, { opacity: 1 }], shrink)
    // Different easing across and down bends the path into a curve.
    across.animate([{ transform: 'none' }, { transform: `translateX(${dx}px)` }], { ...move, easing: 'ease-out' })
    const landing = dot.animate([{ transform: 'none' }, { transform: `translateY(${dy}px) scale(0.6)` }], { ...move, easing: EASE_IN_OUT })
    // The page never depends on the browser reporting the end, which it may not do for a page in the background.
    await Promise.race([landing.finished, new Promise((go) => setTimeout(go, delay + 1000))])
  } catch { /* cancelled, for example when the page is hidden */ } finally { layer.remove() }
}

/** Remembers where everything marked data-flip is. Call the result after the page changed, and it all glides to its new place. */
export function glide(root: Element | null) {
  const all = () => [...(root?.querySelectorAll<HTMLElement>('[data-flip]') ?? [])]
  const before = new Map(all().map((el) => [el.dataset.flip, el.getBoundingClientRect()]))
  return () => {
    if (calm() || !root) return
    for (const el of all()) {
      const was = before.get(el.dataset.flip), is = el.getBoundingClientRect()
      if (!was) el.animate([{ opacity: 0, transform: 'scale(0.95)' }, { opacity: 1, transform: 'none' }], { duration: 250, easing: EASE_OUT })
      else if (Math.abs(was.left - is.left) + Math.abs(was.top - is.top) > 1) {
        el.animate([{ transform: `translate(${was.left - is.left}px, ${was.top - is.top}px)` }, { transform: 'none' }], { duration: 280, easing: EASE_OUT })
      }
    }
  }
}
