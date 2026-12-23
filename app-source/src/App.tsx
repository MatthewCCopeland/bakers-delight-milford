import { useDeferredValue, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { flushSync } from 'react-dom'
import { ArrowLeftIcon, CircleUserRoundIcon, FileSpreadsheetIcon, InfoIcon, ListChecksIcon, LogOutIcon, PlusIcon, SearchIcon, SearchXIcon, ShieldCheckIcon, ShoppingBagIcon, SigmaIcon, XIcon } from 'lucide-react'
import { toast } from 'sonner'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { DropdownMenu, DropdownMenuContent, DropdownMenuGroup, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '@/components/ui/empty'
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from '@/components/ui/input-group'
import { Skeleton } from '@/components/ui/skeleton'
import { Toaster } from '@/components/ui/sonner'
import { Sidebar, SidebarContent, SidebarGroup, SidebarHeader, SidebarInset, SidebarMenu, SidebarMenuBadge, SidebarMenuButton, SidebarMenuItem, SidebarProvider, SidebarTrigger } from '@/components/ui/sidebar'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { useIsMobile } from '@/hooks/use-mobile'
import { getSession, onSession, sheetLink, signOut, type Row } from '@/lib/google'
import { putBack, startDraft, whyNotSaved, type Draft, type Removed } from '@/lib/edit'
import { clock, getList, matches, onList, plural, setEditing, tick, totalUp, units, whenSaveFails, type Order } from '@/lib/orders'
import { minutes } from '@/lib/cells'
import { fly, glide, highlight } from '@/lib/motion'
import { cn } from '@/lib/utils'
import { PackCard, PickupCard, TotalCard, type Act } from '@/screens/order-cards'
import { OrderForm } from '@/screens/order-form'
import { Gatekeeper, Intro, Message } from '@/screens/sign-in'

type View = 'pack' | 'pickup' | 'totals'
type Filter = 'todo' | 'done' | 'check'
type Place = 'pickup' | 'todo' | 'done' // the Pickup screen, or one of the filters
const place = (to: Place) => document.querySelector(to === 'pickup' ? '[data-screen=pickup]' : `[data-filter=${to}]`)
const UNDO = 'undo'
const HOLD = 1000 // how long the ring in order-cards.tsx takes
const GRID = 'grid items-start gap-4 @lg:grid-cols-2 @5xl:grid-cols-3'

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
  const at = minutes(time) // 9999 for words like Morning, which are never late
  const mins = now === null || at === 9999 ? 99 : at - now
  return (
    <div data-flip={'at ' + time} className="flex items-center gap-2">
      <h2 className="text-lg font-semibold whitespace-nowrap tabular-nums">{time || 'No pickup time'}</h2>
      {view === 'pack' && left.length > 0 && mins <= 30 && (mins < 0
        ? <Badge variant="destructive">Late</Badge>
        : <Badge>Due in {mins} min</Badge>)}
      <span className="ml-auto truncate text-sm text-muted-foreground">
        {view === 'pickup' ? plural(orders.length, 'order') : left.length ? plural(units(left), 'item') + ' left' : 'All packed'}
      </span>
    </div>
  )
}

export default function App() {
  const { gate, email, signedIn } = useSyncExternalStore(onSession, getSession)
  const { orders, message, upToDate } = useSyncExternalStore(onList, getList)
  const mobile = useIsMobile()
  const [view, setView] = useState<View>(startView)
  const [filter, setFilter] = useState<Filter>('todo')
  const [search, setSearch] = useState('')
  const [open, setOpen] = useState('')
  // Orders finished on this screen wait while a ring fills. Then they fly to their next place.
  const [keep, setKeep] = useState<ReadonlySet<string>>(new Set())
  const [draft, setDraft] = useState<Draft | null>(null)
  // The last tick of an order isn't saved until someone confirms the order. So no other phone sees it as ready before that,
  // and if this page closes first, the order still has an item left to pack.
  const [held, setHeld] = useState<ReadonlySet<string>>(new Set())
  const isHeld = (r: Row) => held.has(r.row + r.key) && !r.packed && !r.picked
  const [flying, setFlying] = useState<Place[]>([])
  const [cameFrom, setCameFrom] = useState<{ open: string; search: string; y: number } | null>(null)
  const listRef = useRef<HTMLDivElement>(null)
  const touched = useRef(0)
  const moved = useRef(0)
  const since = useRef(new Map<string, number>())
  const q = useDeferredValue(search.trim().toLowerCase())

  useEffect(() => {
    whenSaveFails(() => toast.dismiss(UNDO))
    const touch = () => { touched.current = Date.now() }
    const events = ['pointerdown', 'pointerup', 'scroll']
    events.forEach((type) => addEventListener(type, touch, { passive: true }))
    return () => events.forEach((type) => removeEventListener(type, touch))
  }, [])

  useEffect(() => setEditing(!!draft), [draft])

  const go = (v: View, f: Filter = 'todo') => {
    setCameFrom(null); setView(v); setFilter(f); setOpen(''); setKeep(new Set())
    if (v !== view) setSearch('')
    try { sessionStorage.setItem('view', v) } catch { /* only a convenience */ }
    scrollTo(0, 0)
  }
  /** From Totals to one order, and back to the same spot. */
  const goTo = (o: Order) => {
    const spot = { open, search, y: scrollY }
    flushSync(() => { go(o.left.length ? 'pack' : 'pickup', o.gone ? 'done' : 'todo'); setCameFrom(spot) })
    const card = document.querySelector(`[data-flip="${CSS.escape(o.k)}"]`)
    card?.scrollIntoView({ block: 'center' })
    highlight(card)
  }
  const goBack = () => {
    flushSync(() => { go('totals'); setOpen(cameFrom!.open); setSearch(cameFrom!.search) })
    scrollTo(0, cameFrom!.y)
  }
  const release = (rows: Row[]) => setHeld((h) => new Set([...h].filter((x) => !rows.some((r) => r.row + r.key === x))))
  const act: Act = (order, rows, field, value, said) => {
    if (Date.now() - moved.current < 300) return // the list was still closing up, so this tap was meant for another order
    if (field === 'packed' && view !== 'pickup') {
      const [row] = rows, waiting = order.items.filter(isHeld)
      if (value && order.left.every((r) => r === row || isHeld(r))) { setHeld((h) => new Set(h).add(row.row + row.key)); toast.dismiss(UNDO); return }
      if (!value && waiting.length) {
        release(waiting)
        if (waiting.includes(row)) return
        tick(waiting, 'packed', true) // no longer the last one
      }
    }
    save(order, rows, field, value, said)
  }
  const confirm = (order: Order) => {
    save(order, order.items.filter(isHeld), 'packed', true, order.customer + ' is packed. Ready in Pickup')
    release(order.items)
  }
  const save: Act = (order, rows, field, value, said) => {
    const change = (to: Parameters<typeof tick>[2]) => {
      const settle = glide(listRef.current)
      touched.current = Date.now()
      flushSync(() => {
        setKeep((k) => new Set(k).add(order.k))
        tick(rows, field, to)
      })
      settle()
    }
    change(value)
    if (!said) { toast.dismiss(UNDO); return }
    const undo = () => change((r) => r[field] ?? '') // back to what each row said before
    toast(said, { id: UNDO, duration: 8000, action: { label: 'Undo', onClick: undo } })
  }

  const edit = (order: Order | null) => { toast.dismiss(UNDO); setDraft(startDraft(order)) }
  const saved = (said: string, removed: Removed) => {
    const undo = () => { putBack(removed).then(() => toast('Put back on the list', { id: UNDO }), (e) => toast.error(whyNotSaved(e).replace('tap Save', 'try'), { id: UNDO, duration: 15000 })) }
    toast(said, { id: UNDO, duration: removed.length ? 15000 : 4000, action: removed.length ? { label: 'Undo', onClick: undo } : undefined })
  }

  const counts = useMemo(() => {
    const all = orders ?? []
    const waiting = all.filter((o) => !o.gone)
    const todo = waiting.filter((o) => o.left.length)
    return { all, waiting: waiting.length, todo: todo.length, ready: waiting.length - todo.length, gone: all.length - waiting.length, check: all.filter((o) => o.check).length, units: units(todo.flatMap((o) => o.left)) }
  }, [orders])

  // Whether an order belongs in the list as it is filtered now.
  const fits = (o: Order) => filter === 'check' ? o.check : view === 'pack' ? !o.gone && (filter === 'todo') === !!o.left.length : (filter === 'done') === o.gone
  // A search looks through every order, so nobody at the counter is missed because of a filter.
  const shown = counts.all.filter((o) => q ? matches(o, q) : keep.has(o.k) || fits(o))
  const leaving = q || view === 'totals' ? [] : shown.filter((o) => !fits(o))
  const nextPlace = (o: Order): Place => view === 'pack' ? (o.left.length ? 'todo' : 'pickup') : o.gone ? 'done' : 'todo'
  // An order counts in its new place once it has landed there.
  const landed = (n: number, at: Place) => Math.max(0, n - leaving.filter((o) => nextPlace(o) === at).length - flying.filter((to) => to === at).length)

  useEffect(() => {
    // An order that is unticked again stays, and starts over the next time it is finished.
    for (const k of since.current.keys()) if (!leaving.some((o) => o.k === k)) since.current.delete(k)
    for (const o of leaving) if (!since.current.has(o.k)) since.current.set(o.k, Date.now())
    if (!leaving.length) return
    const moveOn = () => {
      const due = leaving.filter((o) => Date.now() - since.current.get(o.k)! >= HOLD)
      if (!due.length) return
      const settle = glide(listRef.current)
      const flights = due.map((o, i) => {
        const to = nextPlace(o)
        const card = document.querySelector(`[data-flip="${CSS.escape(o.k)}"]`)
        return { to, done: i < 4 ? fly(card, place(to), document.querySelector(`[data-screen=${to === 'todo' && view === 'pack' ? 'pack' : 'pickup'}] svg`), i * 80) : Promise.resolve() }
      })
      flushSync(() => { setKeep((k) => new Set([...k].filter((x) => !due.some((o) => o.k === x)))); setFlying((f) => [...f, ...flights.map((x) => x.to)]) })
      settle()
      moved.current = Date.now()
      flights.forEach(({ to, done }) => void done.then(() => {
        setFlying((f) => f.filter((_, n) => n !== f.indexOf(to)))
        highlight(place(to))
      }))
    }
    // Not while someone is tapping or scrolling, so the list never moves under a finger. This goes by time alone: a phone
    // doesn't always say when a finger is lifted, and waiting for that could hold an order here for good.
    const timer = setInterval(() => { if (Date.now() - touched.current > 500) moveOn() }, 100)
    return () => clearInterval(timer)
  })

  const screens = [
    { v: 'pack', name: 'Pack', count: counts.todo, icon: ListChecksIcon },
    { v: 'pickup', name: 'Pickup', count: landed(counts.ready, 'pickup'), icon: ShoppingBagIcon },
    { v: 'totals', name: 'Totals', count: counts.units, icon: SigmaIcon },
  ] as const
  const filters: [Filter, string, number][] = view === 'pack'
    ? [['todo', 'To pack', landed(counts.todo, 'todo')], ['done', 'Packed', landed(counts.ready, 'pickup')], ...(counts.check ? [['check', 'To check', counts.check] as [Filter, string, number]] : [])]
    : [['todo', 'Waiting', landed(counts.waiting, 'todo')], ['done', 'Picked up', landed(counts.gone, 'done')]]

  const totals = useMemo(() => (view === 'totals' ? totalUp(counts.all).filter((t) => t.k.includes(q)) : []), [view, counts, q])
  const nothing = q ? 'Nothing matches that search'
    : !counts.all.length ? 'No orders yet'
    : view === 'pack' ? (filter === 'todo' ? 'Everything is packed' : 'Nothing packed and waiting')
    : filter === 'todo' ? 'Every order has been picked up' : 'No orders picked up yet'

  const logo = <img src="./icon.png" alt="Bakers Delight" width="32" height="32" className="size-8 shrink-0 rounded-md" />
  const title = <h1 className="truncate font-medium">Christmas orders</h1>
  const menu = (
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button id="account" data-no-renew variant="ghost" size="icon" aria-label="Account and sign out" className="ml-auto size-11" />}>
        <CircleUserRoundIcon className="size-5" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-auto min-w-56">
        {(signedIn || email) && (
          <>
            <DropdownMenuGroup>
              <DropdownMenuLabel className="wrap-anywhere">{email ? 'Signed in as ' + email : 'Signed in'}</DropdownMenuLabel>
              <DropdownMenuItem id="sign-out" className="h-11" onClick={signOut}><LogOutIcon />Sign out</DropdownMenuItem>
            </DropdownMenuGroup>
            <DropdownMenuSeparator />
            {signedIn && sheetLink && <DropdownMenuItem id="open-sheet" className="h-11" render={<a href={sheetLink} target="_blank" rel="noopener noreferrer" />}><FileSpreadsheetIcon />Open Google Sheet</DropdownMenuItem>}
          </>
        )}
        <DropdownMenuItem className="h-11" render={<a href="./about.html" />}><InfoIcon />About</DropdownMenuItem>
        <DropdownMenuItem className="h-11" render={<a href="./privacy.html" />}><ShieldCheckIcon />Privacy</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
  const bar = 'sticky top-0 z-10 flex flex-wrap items-center gap-x-2 border-b bg-background px-4 pt-[env(safe-area-inset-top)] pr-[max(1rem,env(safe-area-inset-right))]'
  const body = '@container mx-auto flex w-full max-w-7xl flex-1 flex-col gap-4 p-4 pr-[max(1rem,env(safe-area-inset-right))]'

  if (!orders) {
    return (
      <div className="flex min-h-svh flex-col pb-[env(safe-area-inset-bottom)]">
        <header className={cn(bar, 'min-h-14 pl-[max(1rem,env(safe-area-inset-left))]')}>{logo}{title}{menu}</header>
        <main className={cn(body, 'pl-[max(1rem,env(safe-area-inset-left))]')}>
          {message && <Message text={message} />}
          {gate?.kind === 'first' ? <Intro problem={gate.problem} /> : gate ? <Gatekeeper gate={gate} /> : (
            <div role="status" aria-label="Loading orders" className={GRID}>
              {[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-44" />)}
            </div>
          )}
        </main>
      </div>
    )
  }

  return (
    <SidebarProvider className="[--sidebar-width-icon:calc(3.75rem+env(safe-area-inset-left))]! [--sidebar-width:calc(14rem+env(safe-area-inset-left))]! sideways:[--sidebar-width:calc(11.5rem+env(safe-area-inset-left))]!">
      {!mobile && (
        <Sidebar collapsible="icon" className="pt-[env(safe-area-inset-top)] pl-[env(safe-area-inset-left)]">
          <SidebarHeader className="h-14 flex-row items-center px-3.5">{logo}<div className="min-w-0 text-sm group-data-[collapsible=icon]:hidden">{title}</div></SidebarHeader>
          <SidebarContent>
            <SidebarGroup>
              <SidebarMenu>
                {screens.map(({ v, name, count, icon: Icon }) => (
                  <SidebarMenuItem key={v}>
                    <SidebarMenuButton data-screen={v} size="lg" isActive={view === v} aria-current={view === v ? 'page' : undefined} onClick={() => go(v)}
                      className="px-3.5 group-data-[collapsible=icon]:size-11! group-data-[collapsible=icon]:px-3.5! data-active:[&_svg]:text-brand">
                      <Icon aria-hidden /><span>{name}</span>
                    </SidebarMenuButton>
                    <SidebarMenuBadge className="right-2 top-3.5!">{count}</SidebarMenuBadge>
                  </SidebarMenuItem>
                ))}
              </SidebarMenu>
            </SidebarGroup>
          </SidebarContent>
        </Sidebar>
      )}
      <SidebarInset className="min-w-0">
        <header className={cn(bar, mobile ? 'pb-2' : 'h-[calc(3.5rem+env(safe-area-inset-top))] flex-nowrap pl-2')}>
          {mobile ? !cameFrom && <>{logo}{title}</> : <SidebarTrigger className="size-11" />}
          {cameFrom && <Button id="back" variant="ghost" className="h-11" onClick={goBack}><ArrowLeftIcon />Back to Totals</Button>}
          <InputGroup className={cn('h-11', mobile ? 'order-last' : 'max-w-md')}>
            <InputGroupAddon><SearchIcon /></InputGroupAddon>
            <InputGroupInput id="search" type="search" enterKeyHint="search" autoComplete="off" aria-label="Find a name, phone or item" placeholder="Find a name, phone or item"
              className="text-base [&::-webkit-search-cancel-button]:hidden" value={search} onChange={(e) => { setSearch(e.target.value); setOpen('') }} />
            {search && <InputGroupAddon align="inline-end"><InputGroupButton aria-label="Clear search" className="size-10" onClick={() => setSearch('')}><XIcon /></InputGroupButton></InputGroupAddon>}
          </InputGroup>
          {menu}
        </header>

        <div className={cn(body, mobile && 'pb-[calc(5rem+env(safe-area-inset-bottom))]')}>
          {message && <Message text={message} />}
          {gate && gate.kind !== 'first' && <Gatekeeper gate={gate} />}
          {gate?.kind === 'first' && <Intro problem={gate.problem} />}
          {view !== 'totals' && !q && (
            <div className="flex items-start gap-2">
              <ToggleGroup variant="outline" className="flex-wrap" value={[filter]} onValueChange={([f]) => f && go(view, f as Filter)} aria-label="Which orders to show">
                {filters.map(([f, name, n]) => <ToggleGroupItem key={f} value={f} data-filter={f} className="h-11">{name} <span className="text-muted-foreground tabular-nums">{n}</span></ToggleGroupItem>)}
              </ToggleGroup>
              <Button id="add-order" variant="outline" aria-label="Add order" className="ml-auto h-11 min-w-11" onClick={() => edit(null)}><PlusIcon /><span className="hidden @lg:inline">Add order</span></Button>
            </div>
          )}
          {view === 'totals' ? (
            <div className={GRID}>{totals.map((t) => <TotalCard key={t.k} total={t} goTo={goTo} open={open === t.k} setOpen={(on) => setOpen(on ? t.k : '')} />)}</div>
          ) : (
            <div ref={listRef} className={GRID}>
              {groupByTime(shown).map(([time, list]) => (
                <section key={time} className={cn('grid gap-2', list.length > 1 && '@lg:col-span-2', list.length > 2 && '@5xl:col-span-3')}>
                  <TimeHeading time={time} orders={list} view={view} />
                  <div className={cn('grid items-start gap-4', list.length > 1 && '@lg:grid-cols-2', list.length > 2 && '@5xl:grid-cols-3')}>
                    {list.map((o) => view === 'pack' ? <PackCard key={o.k} order={o} leaving={leaving.includes(o)} act={act} held={isHeld} confirm={confirm} edit={() => edit(o)} />
                      : <PickupCard key={o.k} order={o} leaving={leaving.includes(o)} act={act} edit={() => edit(o)} />)}
                  </div>
                </section>
              ))}
            </div>
          )}
          {(view === 'totals' ? !totals.length : !shown.length) && (
            <Empty className="flex-none">
              <EmptyHeader>
                <EmptyMedia variant="icon">{q ? <SearchXIcon /> : <ListChecksIcon />}</EmptyMedia>
                <EmptyTitle>{nothing}</EmptyTitle>
                {q && <EmptyDescription>Try part of the name, the phone number or an item.</EmptyDescription>}
              </EmptyHeader>
            </Empty>
          )}
          <p className="mt-auto text-center text-xs text-muted-foreground">Up to date at {upToDate}</p>
        </div>
      </SidebarInset>

      {mobile && (
        <nav aria-label="Screens" className="fixed inset-x-0 bottom-0 z-10 grid grid-cols-3 gap-1 border-t bg-background p-1 pb-[max(0.25rem,env(safe-area-inset-bottom))]">
          {screens.map(({ v, name, count, icon: Icon }) => (
            <Button key={v} data-screen={v} variant="ghost" aria-current={view === v ? 'page' : undefined} onClick={() => go(v)}
              className="relative h-14 flex-col gap-1 text-muted-foreground aria-[current]:text-foreground aria-[current]:[&_svg]:text-brand">
              <Icon className="size-5" aria-hidden />{name}
              {count > 0 && <Badge variant="secondary" className="absolute top-0.5 left-1/2 ml-2.5 min-w-5 px-1 tabular-nums">{count}</Badge>}
            </Button>
          ))}
        </nav>
      )}
      {draft && <OrderForm draft={draft} setDraft={setDraft} orders={counts.all} hasPaid={!counts.all.length || counts.all.some((o) => o.paid !== null)} onSaved={saved} />}
      <Toaster position={mobile ? 'bottom-center' : 'bottom-right'} mobileOffset={mobile ? { bottom: 'calc(4.75rem + env(safe-area-inset-bottom))' } : undefined}
        toastOptions={{ classNames: { actionButton: 'h-9! px-3!' } }} />
    </SidebarProvider>
  )
}
