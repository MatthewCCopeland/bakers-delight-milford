import { useDeferredValue, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { CircleUserRoundIcon, InfoIcon, ListChecksIcon, LogOutIcon, SearchIcon, SearchXIcon, ShoppingBagIcon, SigmaIcon, XIcon } from 'lucide-react'
import { toast } from 'sonner'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '@/components/ui/empty'
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from '@/components/ui/input-group'
import { Skeleton } from '@/components/ui/skeleton'
import { Toaster } from '@/components/ui/sonner'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { useMediaQuery } from '@/hooks/use-media-query'
import { getSession, onSession, signOut, type Row } from '@/lib/google'
import { clock, getList, matches, onList, plural, tick, totalUp, units, whenSaveFails, type Order } from '@/lib/orders'
import { cn } from '@/lib/utils'
import { PackCard, PickupCard, TotalCard, type Act } from '@/screens/order-cards'
import { Gatekeeper, Intro, Message } from '@/screens/sign-in'

type View = 'pack' | 'pickup' | 'totals'
type Filter = 'todo' | 'done' | 'check'
const UNDO = 'undo'
const RAIL = '(min-width: 768px), (orientation: landscape) and (max-height: 500px)'

// Kept for this tab only, so renewing the sign-in brings people back to the screen they were on.
function startView(): View {
  try { const v = sessionStorage.getItem('view'); return v === 'pickup' || v === 'totals' ? v : 'pack' } catch { return 'pack' }
}

function groupByTime(orders: Order[]) {
  const times = new Map<string, Order[]>()
  orders.forEach((o) => times.set(o.time, [...(times.get(o.time) ?? []), o]))
  return [...times]
}

function TimeHeading({ time, orders, view }: { time: string; orders: Order[]; view: View }) {
  const now = clock()
  const left = orders.flatMap((o) => (o.gone ? [] : o.left))
  const mins = now === null || orders[0].at === 9999 ? 99 : orders[0].at - now
  return (
    <div className="flex items-center gap-2.5 px-1">
      <h2 className="text-2xl font-semibold whitespace-nowrap tabular-nums short:text-xl">{time || 'No pickup time'}</h2>
      {view === 'pack' && left.length > 0 && mins <= 30 && (mins < 0
        ? <Badge variant="destructive" className="h-7 px-2.5 text-sm">Late</Badge>
        : <Badge className="h-7 bg-warn px-2.5 text-sm text-warn-foreground">Due in {mins} min</Badge>)}
      <span className="ml-auto truncate text-sm text-muted-foreground">
        {view === 'pickup' ? plural(orders.length, 'order') : left.length ? plural(units(left), 'item') + ' left' : 'All packed'}
      </span>
    </div>
  )
}

export default function App() {
  const { gate, email, signedIn } = useSyncExternalStore(onSession, getSession)
  const { orders, message, upToDate } = useSyncExternalStore(onList, getList)
  const rail = useMediaQuery(RAIL)
  const [view, setView] = useState<View>(startView)
  const [filter, setFilter] = useState<Filter>('todo')
  const [search, setSearch] = useState('')
  const [open, setOpen] = useState('')
  // Orders finished on this screen stay where they are for a while, so nothing jumps under a finger.
  const [keep, setKeep] = useState<ReadonlySet<string>>(new Set())
  const touched = useRef(0)
  const q = useDeferredValue(search.trim().toLowerCase())

  useEffect(() => {
    whenSaveFails(() => toast.dismiss(UNDO))
    const timer = setInterval(() => {
      if (Date.now() - touched.current > 20000) setKeep((k) => (k.size ? new Set() : k))
    }, 2000)
    return () => clearInterval(timer)
  }, [])

  const go = (v: View, f: Filter = 'todo') => {
    setView(v); setFilter(f); setOpen(''); setKeep(new Set())
    if (v !== view) setSearch('')
    try { sessionStorage.setItem('view', v) } catch { /* only a convenience */ }
    scrollTo(0, 0)
  }
  const act: Act = (order, rows, field, value, said) => {
    touched.current = Date.now()
    setKeep((k) => new Set(k).add(order.k))
    if (field === 'picked') setOpen('')
    tick(rows, field, value)
    if (!said) { toast.dismiss(UNDO); return }
    const undo = (undone: Row[]) => { touched.current = Date.now(); tick(undone, field, !value) }
    toast(said, { id: UNDO, duration: 8000, action: { label: 'Undo', onClick: () => undo(rows) } })
  }

  const counts = useMemo(() => {
    const all = orders ?? []
    const waiting = all.filter((o) => !o.gone)
    const todo = waiting.filter((o) => o.left.length)
    return { all, waiting: waiting.length, todo: todo.length, ready: waiting.length - todo.length, gone: all.length - waiting.length, check: all.filter((o) => o.check).length, units: units(todo.flatMap((o) => o.left)) }
  }, [orders])

  const tabs = [
    { v: 'pack', name: 'Pack', note: plural(counts.todo, 'order'), icon: ListChecksIcon },
    { v: 'pickup', name: 'Pickup', note: counts.ready + ' ready', icon: ShoppingBagIcon },
    { v: 'totals', name: 'Totals', note: counts.units + ' to pack', icon: SigmaIcon },
  ] as const
  const filters: [Filter, string, number][] = view === 'pack'
    ? [['todo', 'To pack', counts.todo], ['done', 'Packed', counts.ready], ...(counts.check ? [['check', 'To check', counts.check] as [Filter, string, number]] : [])]
    : [['todo', 'Waiting', counts.waiting], ['done', 'Picked up', counts.gone]]

  // A search looks through every order, so nobody at the counter is missed because of a filter.
  const shown = counts.all.filter((o) => q ? matches(o, q)
    : keep.has(o.k) || (filter === 'check' ? o.check : view === 'pack' ? !o.gone && (filter === 'todo') === !!o.left.length : (filter === 'done') === o.gone))
  const totals = useMemo(() => (view === 'totals' ? totalUp(counts.all).filter((t) => t.k.includes(q)) : []), [view, counts, q])
  const nothing = q ? 'Nothing matches that search'
    : !counts.all.length ? 'No orders yet'
    : view === 'pack' ? (filter === 'todo' ? 'Everything is packed' : 'Nothing packed and waiting')
    : filter === 'todo' ? 'Every order has been picked up' : 'No orders picked up yet'

  const title = (
    <div className="flex min-w-0 items-center gap-2.5 md:shrink-0 short:shrink-0">
      <img src="./icon.png" alt="Bakers Delight" width="32" height="32" className="size-8 shrink-0 rounded-md" />
      <h1 className="truncate text-lg font-semibold">Christmas orders</h1>
    </div>
  )
  const menu = (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button id="account" data-no-renew variant="ghost" aria-label="Account and sign out" className="size-11 rounded-full"><CircleUserRoundIcon className="size-6" /></Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-auto max-w-[calc(100vw-1rem)] min-w-60">
        {(signedIn || email) && (
          <>
            <DropdownMenuLabel className="px-3 py-2 text-sm font-normal wrap-anywhere">Signed in{email && <> as <span className="block text-base font-medium text-foreground">{email}</span></>}</DropdownMenuLabel>
            <DropdownMenuSeparator />
            <DropdownMenuItem id="sign-out" className="min-h-12 gap-3 px-3 text-base" onSelect={signOut}><LogOutIcon className="size-5" />Sign out</DropdownMenuItem>
          </>
        )}
        <DropdownMenuItem asChild className="min-h-12 gap-3 px-3 text-base"><a href="about.html"><InfoIcon className="size-5" />About and privacy</a></DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
  const page = 'flex min-h-dvh flex-col pr-[env(safe-area-inset-right)]'
  const bar = 'sticky top-0 z-20 border-b bg-card pt-[env(safe-area-inset-top)]'
  const body = 'mx-auto flex w-full max-w-7xl flex-1 flex-col gap-4 px-4 pt-4 pb-4 short:gap-2.5 short:px-3 short:pt-2.5'

  if (!orders) {
    return (
      <div className={cn(page, 'pl-[env(safe-area-inset-left)]')}>
        <header className="border-b bg-card pt-[env(safe-area-inset-top)]"><div className="mx-auto flex h-14 max-w-7xl items-center justify-between px-4 short:h-12">{title}{menu}</div></header>
        <main className={cn(body, 'pb-[max(1rem,env(safe-area-inset-bottom))]')}>
          {message && <Message text={message} />}
          {gate?.kind === 'first' ? <Intro problem={gate.problem} /> : gate ? <Gatekeeper gate={gate} /> : (
            <div role="status" aria-label="Loading orders" className="grid gap-4 md:grid-cols-2 short:grid-cols-2">
              {[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-44 rounded-xl" />)}
            </div>
          )}
        </main>
      </div>
    )
  }

  return (
    <Tabs value={view} onValueChange={(v) => go(v as View)} orientation={rail ? 'vertical' : 'horizontal'} className="gap-0">
      <div className={cn(page, 'pb-[calc(5.25rem+env(safe-area-inset-bottom))] rail:pb-0 rail:pl-[calc(6.5rem+env(safe-area-inset-left))] short:pl-[calc(5.5rem+env(safe-area-inset-left))]')}>
        <header className={bar}>
          <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-x-4 gap-y-1.5 px-4 pt-1.5 pb-3 md:flex-nowrap md:py-3 short:flex-nowrap short:px-3 short:py-1.5">
            {title}
            <InputGroup className="order-last h-12 border-border bg-background md:order-none md:ml-auto md:max-w-md short:order-none short:h-11 short:max-w-none short:flex-1">
              <InputGroupAddon><SearchIcon className="size-5" /></InputGroupAddon>
              <InputGroupInput id="search" type="search" enterKeyHint="search" autoComplete="off" aria-label="Find a name, phone or item" placeholder="Find a name, phone or item"
                className="h-full text-base md:text-base [&::-webkit-search-cancel-button]:hidden" value={search} onChange={(e) => { setSearch(e.target.value); setOpen('') }} />
              {search && <InputGroupAddon align="inline-end"><InputGroupButton aria-label="Clear search" className="size-10" onClick={() => setSearch('')}><XIcon className="size-5" /></InputGroupButton></InputGroupAddon>}
            </InputGroup>
            {menu}
          </div>
        </header>

        <main className={body}>
          {message && <Message text={message} />}
          {gate && gate.kind !== 'first' && <Gatekeeper gate={gate} />}
          {gate?.kind === 'first' && <Intro problem={gate.problem} />}
          {view !== 'totals' && !q && (
            <ToggleGroup type="single" spacing={2} value={filter} onValueChange={(f) => f && go(view, f as Filter)} aria-label="Which orders to show" className="max-w-full flex-wrap">
              {filters.map(([f, name, n]) => (
                <ToggleGroupItem key={f} value={f} variant="outline" className="h-11 rounded-full bg-card px-4 text-base data-[state=on]:border-foreground data-[state=on]:bg-foreground data-[state=on]:text-background">
                  {name} <span className="tabular-nums">{n}</span>
                </ToggleGroupItem>
              ))}
            </ToggleGroup>
          )}
          {(['pack', 'pickup'] as const).map((v) => (
            <TabsContent key={v} value={v} className="flex-none text-base">
              <div className="grid grid-cols-1 items-start gap-x-4 gap-y-5 min-[640px]:grid-cols-2 xl:grid-cols-3 short:gap-x-3 short:gap-y-3">
                {groupByTime(shown).map(([time, list]) => (
                  <section key={time} className={cn('flex flex-col gap-2.5 short:gap-1.5', list.length > 1 && 'min-[640px]:col-span-2', list.length > 2 && 'xl:col-span-3')}>
                    <TimeHeading time={time} orders={list} view={v} />
                    <div className={cn('grid items-start gap-3', list.length > 1 && 'min-[640px]:grid-cols-2 min-[640px]:gap-x-4 short:gap-x-3', list.length > 2 && 'xl:grid-cols-3')}>
                      {list.map((o) => v === 'pack' ? <PackCard key={o.k} order={o} act={act} />
                        : <PickupCard key={o.k} order={o} act={act} open={open === o.k} setOpen={(on) => setOpen(on ? o.k : '')} />)}
                    </div>
                  </section>
                ))}
              </div>
            </TabsContent>
          ))}
          <TabsContent value="totals" className="flex-none text-base">
            <div className="grid items-start gap-3 min-[640px]:grid-cols-2 xl:grid-cols-3">
              {totals.map((t) => <TotalCard key={t.k} total={t} act={act} open={open === t.k} setOpen={(on) => setOpen(on ? t.k : '')} />)}
            </div>
          </TabsContent>
          {(view === 'totals' ? !totals.length : !shown.length) && (
            <Empty className="flex-none">
              <EmptyHeader>
                <EmptyMedia variant="icon">{q ? <SearchXIcon /> : <ListChecksIcon />}</EmptyMedia>
                <EmptyTitle className="text-lg">{nothing}</EmptyTitle>
                {q && <EmptyDescription className="text-base">Try part of the name, the phone number or an item.</EmptyDescription>}
              </EmptyHeader>
            </Empty>
          )}
          <p className="mt-auto pt-4 text-center text-sm text-muted-foreground">Up to date at {upToDate}. Checks for changes every 10 seconds.</p>
        </main>
      </div>

      <nav aria-label="Screens" className="fixed inset-x-0 bottom-0 z-30 border-t bg-card pb-[env(safe-area-inset-bottom)] rail:inset-y-0 rail:right-auto rail:border-t-0 rail:border-r rail:pt-[env(safe-area-inset-top)] rail:pl-[env(safe-area-inset-left)]">
        <TabsList className="mx-auto grid h-auto! w-full max-w-xl grid-cols-3 gap-1.5 rounded-none bg-transparent p-2 rail:h-full! rail:w-26 rail:grid-cols-1 rail:content-start rail:gap-2 short:w-22 short:auto-rows-fr short:content-stretch short:gap-1 short:p-1.5">
          {tabs.map(({ v, name, note, icon: Icon }) => (
            <TabsTrigger key={v} value={v} className="h-auto min-h-16 flex-col justify-center! gap-0.5 px-1 py-1.5 whitespace-normal text-muted-foreground after:hidden data-active:bg-secondary! data-active:text-foreground! data-active:shadow-none! data-active:[&_svg]:text-brand rail:min-h-20 short:h-full short:min-h-0">
              <Icon className="size-5!" aria-hidden />
              <span className="text-base leading-tight font-semibold">{name}</span>
              <span className="text-xs leading-tight tabular-nums">{note}</span>
            </TabsTrigger>
          ))}
        </TabsList>
      </nav>
      <Toaster position={rail ? 'bottom-right' : 'bottom-center'} offset={16}
        mobileOffset={{ bottom: rail ? 'calc(12px + env(safe-area-inset-bottom))' : 'calc(5.75rem + env(safe-area-inset-bottom))', left: rail ? 'calc(6.25rem + env(safe-area-inset-left))' : 12, right: 12 }}
        toastOptions={{ classNames: { toast: 'text-base!', title: 'text-base! font-medium!', actionButton: 'h-10! px-4! text-base! bg-primary! text-primary-foreground!' } }} />
    </Tabs>
  )
}
