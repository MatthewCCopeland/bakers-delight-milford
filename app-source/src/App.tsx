import { useDeferredValue, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { flushSync } from 'react-dom'
import { ArrowLeftIcon, CheckCheckIcon, CircleHelpIcon, CircleUserRoundIcon, FileSpreadsheetIcon, InfoIcon, ListChecksIcon, LogOutIcon, PlusIcon, SearchIcon, SearchXIcon, ShieldCheckIcon, ShoppingBagIcon, SigmaIcon, TriangleAlertIcon, XIcon } from 'lucide-react'
import { toast } from 'sonner'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { DropdownMenu, DropdownMenuContent, DropdownMenuGroup, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '@/components/ui/empty'
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from '@/components/ui/input-group'
import { Skeleton } from '@/components/ui/skeleton'
import { Toaster } from '@/components/ui/sonner'
import { Sidebar, SidebarContent, SidebarGroup, SidebarHeader, SidebarInset, SidebarMenu, SidebarMenuBadge, SidebarMenuButton, SidebarMenuItem, SidebarProvider, SidebarTrigger } from '@/components/ui/sidebar'
import { Toggle } from '@/components/ui/toggle'
import { useIsMobile } from '@/hooks/use-mobile'
import { getSession, onSession, sheetLink, signOut, whenUnsure, type Row } from '@/lib/google'
import { putBack, startDraft, whyNotSaved, type Draft, type Removed } from '@/lib/edit'
import { clock, getList, matches, onList, plural, setEditing, short, stageOf, STAGES, tick, totalUp, units, whenSaveFails, type Order, type Stage, type Step } from '@/lib/orders'
import { minutes, readTime } from '@/lib/cells'
import { fly, glide, highlight } from '@/lib/motion'
import { cn } from '@/lib/utils'
import { OrderCard, TotalCard, type Actions } from '@/screens/order-cards'
import { OrderForm } from '@/screens/order-form'
import { Guide, guideIsNew } from '@/screens/guide'
import { Paper } from '@/screens/paper'
import { RunOut } from '@/screens/run-out'
import { Gatekeeper, Intro, Message } from '@/screens/sign-in'

type View = Stage | 'totals'
const place = (to: Stage) => document.querySelector(`[data-screen=${to}]`)
// One message at a time. Each gets its own id, because a new one can't reuse the id of one that is still fading out.
let said = 0
const unsay = () => { toast.dismiss('said' + said) }
const say = (text: string, options: Parameters<typeof toast>[1] = {}, show: (text: string, options: Parameters<typeof toast>[1]) => unknown = toast) => { unsay(); show(text, { id: 'said' + ++said, ...options }) }
const HOLD = 1000 // how long the ring in order-cards.tsx takes
const GRID = 'grid items-start gap-4 @lg:grid-cols-2 @5xl:grid-cols-3'

// Kept for this tab only, so renewing the sign-in brings people back to the screen they were on.
function startView(): View {
  try { const v = sessionStorage.getItem('view'); return v === 'ready' || v === 'gone' || v === 'totals' ? v : 'pack' } catch { return 'pack' }
}

function groupByTime(orders: Order[]) {
  const times = new Map<string, Order[]>()
  orders.forEach((o) => times.set(o.time, [...(times.get(o.time) ?? []), o]))
  return [...times]
}

function TimeHeading({ time, orders, packing }: { time: string; orders: Order[]; packing: boolean }) {
  const now = clock()
  const left = orders.flatMap((o) => (o.gone ? [] : o.left))
  const at = minutes(readTime(time)) // 9999 for words like Morning, which are never late
  const mins = now === null || at >= 1440 ? 99 : at - now
  return (
    <div data-flip={'at ' + time} className="flex items-center gap-2">
      <h2 className="text-lg font-semibold whitespace-nowrap tabular-nums">{time || 'No pickup time'}</h2>
      {packing && left.length > 0 && mins <= 30 && (mins < 0
        ? <Badge variant="destructive">Late</Badge>
        : <Badge>Due in {mins} min</Badge>)}
      <span className="ml-auto truncate text-sm text-muted-foreground">
        {!packing ? plural(orders.length, 'order') : left.length ? plural(units(left), 'item') + ' left' : 'All packed'}
      </span>
    </div>
  )
}

export default function App() {
  const { gate, email, signedIn, layout } = useSyncExternalStore(onSession, getSession)
  const { orders, message, upToDate } = useSyncExternalStore(onList, getList)
  const mobile = useIsMobile()
  const [view, setView] = useState<View>(startView)
  const [onlyChecks, setOnlyChecks] = useState(false)
  const [search, setSearch] = useState('')
  const [open, setOpen] = useState('')
  // Orders finished on this screen wait while a ring fills. Then they fly to their next place.
  const [keep, setKeep] = useState<ReadonlySet<string>>(new Set())
  const [guide, setGuide] = useState(guideIsNew)
  const [paper, setPaper] = useState<Order | null>(null)
  const [runOut, setRunOut] = useState<Order | null>(null)
  const [draft, setDraft] = useState<Draft | null>(null)
  // The last tick of an order isn't saved until someone confirms the order. So no other phone sees it as ready before that,
  // and if this page closes first, the order still has an item left to pack.
  const [held, setHeld] = useState<ReadonlySet<string>>(new Set())
  const [flying, setFlying] = useState<Stage[]>([])
  const [cameFrom, setCameFrom] = useState<{ open: string; search: string; y: number } | null>(null)
  const listRef = useRef<HTMLDivElement>(null)
  const touched = useRef(0)
  const moved = useRef(0)
  const since = useRef(new Map<string, number>())
  const q = useDeferredValue(search.trim().toLowerCase())

  useEffect(() => {
    whenSaveFails(unsay)
    whenUnsure((text) => toast.warning(text, { duration: Infinity, closeButton: true }))
    const touch = () => { touched.current = Date.now() }
    const events = ['pointerdown', 'pointerup', 'scroll']
    events.forEach((type) => addEventListener(type, touch, { passive: true }))
    return () => events.forEach((type) => removeEventListener(type, touch))
  }, [])

  useEffect(() => setEditing(!!draft), [draft])

  const go = (v: View) => {
    moved.current = 0; setCameFrom(null); setView(v); setOnlyChecks(false); setOpen(''); setKeep(new Set())
    if (v !== view) setSearch('')
    try { sessionStorage.setItem('view', v) } catch { /* only a convenience */ }
    scrollTo(0, 0)
  }
  /** From Totals to one order, and back to the same spot. */
  const goTo = (o: Order) => {
    const spot = { open, search, y: scrollY }
    flushSync(() => { go(stageOf(o)); setCameFrom(spot) })
    const card = document.querySelector(`[data-flip="${CSS.escape(o.k)}"]`)
    card?.scrollIntoView({ block: 'center' })
    highlight(card)
  }
  const goBack = () => {
    flushSync(() => { go('totals'); setOpen(cameFrom!.open); setSearch(cameFrom!.search) })
    scrollTo(0, cameFrom!.y)
  }
  const release = (rows: Row[]) => setHeld((h) => new Set([...h].filter((x) => !rows.some((r) => r.row + r.key === x))))
  /** Saves one or more things about an order. Undo puts back what each row said before. */
  const save = (order: Order, steps: Step[], text?: string) => {
    if (Date.now() - moved.current < 300) return // the list was still closing up, so this tap was meant for another order
    const run = (back: boolean) => {
      const settle = glide(listRef.current)
      touched.current = Date.now()
      flushSync(() => {
        setKeep((k) => new Set(k).add(order.k))
        tick(steps, back)
      })
      settle()
    }
    run(false)
    if (text) say(text, { duration: 8000, action: { label: 'Undo', onClick: () => run(true) } })
    else unsay()
  }
  const can: Actions = {
    // An item that ran out is dealt with too, but the order still waits to be confirmed.
    held: (r) => !r.packed && !r.picked && (held.has(r.row + r.key) || short(r) > 0),
    tick(order, row) {
      if (row.picked) { toast('That item has already been picked up'); return }
      if (short(row)) { can.runOut(order); return }
      const waiting = order.items.filter((r) => can.held(r) && !short(r))
      if (waiting.includes(row)) { release([row]); return }
      if (!row.packed && order.left.every((r) => r === row || can.held(r))) { setHeld((h) => new Set(h).add(row.row + row.key)); unsay(); return }
      release(waiting)
      // Whatever was held is no longer the last one, so it can be saved.
      save(order, [...(waiting.length ? [[waiting, 'packed', true] as Step] : []), [[row], 'packed', !row.packed]])
    },
    confirmPacked(order) {
      save(order, [[order.items.filter(can.held), 'packed', true]], order.customer + ' is packed and ready')
      release(order.items)
    },
    confirmPickedUp: (order, paid) => save(order, [...(paid ? [[order.items, 'paid', 'Paid'] as Step] : []), [order.items.filter((r) => !r.picked), 'picked', true]],
      order.customer + (paid ? ' paid and picked up' : ' picked up' + (order.paid === 'Unpaid' ? ', not paid' : ''))),
    setPaid: (order, paid) => save(order, [[order.items, 'paid', paid]], order.customer + ' is marked ' + paid.toLowerCase()),
    moveBack: (order) => save(order, [[order.items, order.gone ? 'picked' : 'packed', false]], order.customer + ' is moved back'),
    edit: (order) => edit(order),
    seePaper: setPaper,
    runOut: (order) => { unsay(); setRunOut(order) },
  }

  const edit = (order: Order | null) => { unsay(); setDraft(startDraft(order)) }
  const saved = (text: string, removed: Removed) => {
    const undo = () => { putBack(removed).then(() => say('Put back on the list'), (e) => say(whyNotSaved(e).replace('tap Save', 'try'), { duration: 15000 }, toast.error)) }
    say(text, { duration: removed.length ? 15000 : 4000, action: removed.length ? { label: 'Undo', onClick: undo } : undefined })
  }

  const all = orders ?? []
  const at = (stage: Stage) => all.filter((o) => stageOf(o) === stage)
  const checks = at('pack').filter((o) => o.check).length
  // A search looks through every stage, so nobody at the counter is missed.
  const shown = all.filter((o) => q ? matches(o, q) : keep.has(o.k) || (stageOf(o) === view && (!onlyChecks || !checks || o.check)))
  const leaving = q || view === 'totals' ? [] : shown.filter((o) => stageOf(o) !== view)
  // An order counts in its new stage once it has landed there.
  const count = (stage: Stage) => Math.max(0, at(stage).length - leaving.filter((o) => stageOf(o) === stage).length - flying.filter((to) => to === stage).length)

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
        const to = stageOf(o)
        const card = document.querySelector(`[data-flip="${CSS.escape(o.k)}"]`)
        return { to, done: i < 4 ? fly(card, place(to), document.querySelector(`[data-screen=${to}] svg`), i * 80) : Promise.resolve() }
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
    { v: 'pack', name: STAGES.pack, n: count('pack'), icon: ListChecksIcon },
    { v: 'ready', name: STAGES.ready, n: count('ready'), icon: ShoppingBagIcon },
    { v: 'gone', name: STAGES.gone, n: count('gone'), icon: CheckCheckIcon },
    { v: 'totals', name: 'Totals', n: units(at('pack').flatMap((o) => o.left)), icon: SigmaIcon },
  ] as const

  const totals = useMemo(() => (view === 'totals' && orders ? totalUp(orders).filter((t) => t.k.includes(q)) : []), [view, orders, q])
  const [nothing, hint] = q ? ['Nothing matches that search', 'Try part of the name, the phone number or an item.']
    : !all.length || view === 'totals' ? ['No orders yet', 'Orders in the Google Sheet show here.']
    : view === 'pack' ? ['Everything is packed', 'Packed orders wait in Ready.']
    : view === 'ready' ? ['Nothing is waiting for pickup', 'An order comes here once you confirm that it is packed.']
    : ['Nothing has been picked up yet', 'An order comes here once you confirm that it is picked up.']

  const logo = <img src="./icon.png" alt="Bakers Delight" width="32" height="32" className="size-8 shrink-0 rounded-md" />
  const title = <h1 className="truncate font-medium">Christmas orders</h1>
  const menu = (
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button id="account" data-no-renew variant="ghost" size="icon" aria-label="Account and sign out" className="size-11" />}>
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
        {signedIn && <DropdownMenuItem id="help" className="h-11" onClick={() => setGuide(true)}><CircleHelpIcon />How it works</DropdownMenuItem>}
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
        <header className={cn(bar, 'min-h-14 pl-[max(1rem,env(safe-area-inset-left))]')}>{logo}{title}<div className="ml-auto">{menu}</div></header>
        <main className={cn(body, 'pl-[max(1rem,env(safe-area-inset-left))]')}>
          {layout && !gate && <Message text={layout} />}
          {message && !layout && <Message text={message} />}
          {gate?.kind === 'first' ? <Intro problem={gate.problem} /> : gate ? <Gatekeeper gate={gate} /> : !layout && (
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
                {screens.map(({ v, name, n, icon: Icon }) => (
                  <SidebarMenuItem key={v}>
                    <SidebarMenuButton data-screen={v} size="lg" isActive={view === v} aria-current={view === v ? 'page' : undefined} onClick={() => go(v)}
                      className="px-3.5 group-data-[collapsible=icon]:size-11! group-data-[collapsible=icon]:px-3.5! data-active:[&_svg]:text-brand">
                      <Icon aria-hidden /><span>{name}</span>
                    </SidebarMenuButton>
                    <SidebarMenuBadge className="right-2 top-3.5!">{n}</SidebarMenuBadge>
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
          <Button id="add-order" variant="ghost" aria-label="Add order" className="ml-auto h-11 min-w-11" onClick={() => edit(null)}><PlusIcon className="size-5" /><span className="hidden lg:inline">Add order</span></Button>
          {menu}
        </header>

        <div className={cn(body, mobile && 'pb-[calc(5rem+env(safe-area-inset-bottom))]')}>
          {layout && !gate && <Message text={layout} />}
          {message && <Message text={message} />}
          {gate && gate.kind !== 'first' && <Gatekeeper gate={gate} />}
          {gate?.kind === 'first' && <Intro problem={gate.problem} />}
          {view === 'pack' && !q && checks > 0 && (
            <Toggle id="checks" variant="outline" className="h-11 self-start" pressed={onlyChecks} onPressedChange={setOnlyChecks}><TriangleAlertIcon />{checks} to check</Toggle>
          )}
          {view === 'totals' ? (
            <div className={GRID}>{totals.map((t) => <TotalCard key={t.k} total={t} goTo={goTo} open={open === t.k} setOpen={(on) => setOpen(on ? t.k : '')} />)}</div>
          ) : (
            <div ref={listRef} className={GRID}>
              {groupByTime(shown).map(([time, list]) => (
                <section key={time} className={cn('grid gap-2', list.length > 1 && '@lg:col-span-2', list.length > 2 && '@5xl:col-span-3')}>
                  <TimeHeading time={time} orders={list} packing={view === 'pack' && !q} />
                  <div className={cn('grid items-start gap-4', list.length > 1 && '@lg:grid-cols-2', list.length > 2 && '@5xl:grid-cols-3')}>
                    {list.map((o) => <OrderCard key={o.k} order={o} leaving={leaving.includes(o)} can={can} showStage={!!q} />)}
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
                <EmptyDescription>{hint}</EmptyDescription>
              </EmptyHeader>
            </Empty>
          )}
          <p className="mt-auto text-center text-xs text-muted-foreground">Up to date at {upToDate}</p>
        </div>
      </SidebarInset>

      {mobile && (
        <nav aria-label="Screens" className="fixed inset-x-0 bottom-0 z-10 grid grid-cols-4 gap-1 border-t bg-background p-1 pb-[max(0.25rem,env(safe-area-inset-bottom))]">
          {screens.map(({ v, name, n, icon: Icon }) => (
            <Button key={v} data-screen={v} variant="ghost" aria-current={view === v ? 'page' : undefined} onClick={() => go(v)}
              className="relative h-14 flex-col gap-1 text-muted-foreground aria-[current]:text-foreground aria-[current]:[&_svg]:text-brand">
              <Icon className="size-5" aria-hidden />{name}
              {n > 0 && <Badge variant="secondary" className="absolute top-0.5 left-1/2 ml-2.5 min-w-5 px-1 tabular-nums">{n}</Badge>}
            </Button>
          ))}
        </nav>
      )}
      {paper && <Paper order={paper} close={() => setPaper(null)} />}
      {guide && !gate && <Guide close={() => setGuide(false)} />}
      {runOut && <RunOut order={runOut} held={can.held} close={() => setRunOut(null)} done={(steps, text) => { save(runOut, steps, text); release(runOut.items) }} />}
      {draft && <OrderForm draft={draft} setDraft={setDraft} orders={all} hasPaid={!all.length || all.some((o) => o.paid !== null)} onSaved={saved} />}
      <Toaster position={mobile ? 'bottom-center' : 'bottom-right'} mobileOffset={mobile ? { bottom: 'calc(4.75rem + env(safe-area-inset-bottom))' } : undefined}
        toastOptions={{ classNames: { actionButton: 'h-9! px-3!' } }} />
    </SidebarProvider>
  )
}
