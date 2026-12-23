import { CakeIcon, CakeSliceIcon, CookieIcon, CroissantIcon, DessertIcon, HamburgerIcon, PackageIcon, WheatIcon, type LucideIcon } from 'lucide-react'
import { Avatar, AvatarFallback } from '@/components/ui/avatar'
import { cn } from '@/lib/utils'

// Soft colours to recognise people and products by. Red is left out, because it always means a problem.
const COLOURS = {
  amber: 'bg-amber-100 text-amber-900 dark:bg-amber-900 dark:text-amber-100',
  lime: 'bg-lime-200 text-lime-900 dark:bg-lime-900 dark:text-lime-100',
  emerald: 'bg-emerald-100 text-emerald-900 dark:bg-emerald-900 dark:text-emerald-100',
  cyan: 'bg-cyan-100 text-cyan-900 dark:bg-cyan-900 dark:text-cyan-100',
  blue: 'bg-blue-100 text-blue-900 dark:bg-blue-900 dark:text-blue-100',
  violet: 'bg-violet-100 text-violet-900 dark:bg-violet-900 dark:text-violet-100',
  fuchsia: 'bg-fuchsia-100 text-fuchsia-900 dark:bg-fuchsia-900 dark:text-fuchsia-100',
  orange: 'bg-orange-200 text-orange-900 dark:bg-orange-900 dark:text-orange-100',
}
const people = Object.values(COLOURS)

/** A customer's initials. The colour comes from the name, so it is the same on every phone and every screen. */
export function Customer({ name, size }: { name: string; size?: 'sm' | 'lg' }) {
  const words = (name === 'No name' ? '' : name).toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []
  const initials = [words[0], words.length > 1 && words.at(-1)].map((w) => (w ? [...w][0] : '')).join('').toUpperCase()
  const sum = [...words.join(' ')].reduce((n, c) => (Math.imul(n, 31) + c.codePointAt(0)!) >>> 0, 7)
  return <Avatar size={size} aria-hidden><AvatarFallback className={cn('font-medium', people[sum % people.length])}>{initials || '?'}</AvatarFallback></Avatar>
}

// The first match wins, so a mince tart is a tart and shortbread is a biscuit. Anything else gets a plain box.
const KINDS: [RegExp, LucideIcon, string][] = [
  [/pudding|trifle|pavlova/, DessertIcon, COLOURS.fuchsia],
  [/\b(tarts?|pies?|slices?|quiches?)\b/, CakeSliceIcon, COLOURS.violet],
  [/cake|stollen|panettone|\blog\b/, CakeIcon, COLOURS.cyan],
  [/biscuit|cookie|shortbread|gingerbread/, CookieIcon, COLOURS.lime],
  [/croissant|danish|pastr/, CroissantIcon, COLOURS.orange],
  [/roll|\bbuns?\b|\bbaps?\b|scroll|scone/, HamburgerIcon, COLOURS.emerald],
  [/loaf|loaves|bread|block|sourdough|baguette|brioche|focaccia|\brye\b|damper|twist|ciabatta|\bcobs?\b|vienna|sandwich|turkish/, WheatIcon, COLOURS.amber],
]

/** What kind of product it is, to spot at a glance. The name always stands beside it. */
export function Product({ item, className }: { item: string; className?: string }) {
  const [, Icon, colour] = KINDS.find(([words]) => words.test(item.toLowerCase())) ?? [, PackageIcon, 'bg-muted text-muted-foreground']
  return <span aria-hidden className={cn('grid size-7 shrink-0 place-items-center rounded-md', colour, className)}><Icon className="size-4" /></span>
}
