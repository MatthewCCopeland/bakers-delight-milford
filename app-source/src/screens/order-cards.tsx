import { BanknoteIcon, CheckCheckIcon, CheckIcon, ChevronDownIcon, ChevronRightIcon, EllipsisVerticalIcon, FileImageIcon, PackageXIcon, PencilIcon, PhoneIcon, TriangleAlertIcon, Undo2Icon } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardFooter, CardHeader, CardTitle } from '@/components/ui/card'
import { Checkbox } from '@/components/ui/checkbox'
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { Item, ItemContent, ItemMedia } from '@/components/ui/item'
import { num } from '@/lib/cells'
import type { Row } from '@/lib/google'
import { NO_ITEM, plural, short, stageOf, STAGES, type Order, type Stage, type Total } from '@/lib/orders'
import { cn } from '@/lib/utils'
import { Customer, Product } from '@/screens/marks'

/** What a card can do to its order. */
export type Actions = {
  tick: (order: Order, row: Row) => void
  held: (row: Row) => boolean // ticked here, not saved yet
  confirmPacked: (order: Order) => void
  confirmPickedUp: (order: Order, paid: boolean) => void
  setPaid: (order: Order, paid: 'Paid' | 'Unpaid') => void
  moveBack: (order: Order) => void
  edit: (order: Order) => void
  runOut: (order: Order) => void
  seePaper: (order: Order) => void
}

const Done = ({ children }: { children: string }) => <Badge variant="secondary"><CheckIcon />{children}</Badge>
const Todo = ({ children }: { children: string }) => <Badge variant="outline" className="h-auto whitespace-normal">{children}</Badge>

const Check = ({ text }: { text: string }) => <span className="flex gap-1.5 text-sm leading-snug text-destructive"><TriangleAlertIcon className="mt-0.5 size-3.5 shrink-0" aria-hidden />Check: {text}</span>

/** Fills once around, then the order moves on. */
const Ring = () => (
  <svg viewBox="0 0 20 20" className="size-5 shrink-0 -rotate-90 fill-none stroke-[3]" role="img" aria-label="Moving on in a moment" data-slot="ring">
    <circle cx="10" cy="10" r="8" className="stroke-border" />
    <circle cx="10" cy="10" r="8" pathLength="100" strokeDasharray="100" className="animate-[ring_1s_linear_both] stroke-foreground" />
  </svg>
)

function ItemRow({ order, row, ticks }: { order: Order; row: Row; ticks?: Actions }) {
  const done = row.packed || row.picked || !!ticks?.held(row)
  return (
    <Item render={ticks ? <label /> : <div />} data-slot="order-item" className={cn('flex-nowrap items-start gap-3 rounded-none border-0 px-4 text-base', ticks ? 'min-h-13 cursor-pointer border-t border-border py-3 select-none' : 'py-1')}>
      {ticks && <Checkbox checked={done} onCheckedChange={() => ticks.tick(order, row)} aria-label={`Packed: ${row.qty} ${row.item}, ${order.customer}`} className="size-6 border-muted-foreground [&_svg]:size-4" />}
      <ItemMedia className="min-w-8 text-base font-semibold tabular-nums">{row.qty || '?'}</ItemMedia>
      <ItemContent className="min-w-0 leading-snug wrap-anywhere">
        <span className={cn(ticks && done && 'text-muted-foreground line-through')}>{row.item || NO_ITEM}</span>
        {short(row) > 0 && <strong className="font-medium text-destructive">{short(row)} of {row.qty} missing</strong>}
        {row.notes && <strong className="font-medium">{row.notes}</strong>}
        {row.picked && !order.gone && <span className="text-sm text-muted-foreground">Already picked up</span>}
        {row.check && <Check text={row.check} />}
        {row.odd.map((text) => <Check key={text} text={text} />)}
      </ItemContent>
    </Item>
  )
}

/** Everything that is needed less often. The ring takes its place while the order moves on. */
function More({ order, stage, leaving, can }: { order: Order; stage: Stage; leaving: boolean; can: Actions }) {
  if (leaving) return <span className="grid size-11 place-items-center"><Ring /></span>
  const { customer, phone, paid } = order
  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button variant="ghost" size="icon" className="size-11" aria-label={'More for ' + customer} />}><EllipsisVerticalIcon /></DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-auto min-w-48">
        <DropdownMenuItem className="h-11" onClick={() => can.edit(order)}><PencilIcon />Edit order</DropdownMenuItem>
        {stage !== 'gone' && order.items[0].missing !== null && <DropdownMenuItem className="h-11" onClick={() => can.runOut(order)}><PackageXIcon />Something ran out</DropdownMenuItem>}
        {order.papers.length > 0 && <DropdownMenuItem className="h-11" onClick={() => can.seePaper(order)}><FileImageIcon />See the paper</DropdownMenuItem>}
        {phone && <DropdownMenuItem className="h-11" render={<a href={'tel:' + phone.replace(/[^\d+]/g, '')} />}><PhoneIcon />Call {phone}</DropdownMenuItem>}
        {paid !== null && <DropdownMenuItem className="h-11" onClick={() => can.setPaid(order, paid === 'Paid' ? 'Unpaid' : 'Paid')}><BanknoteIcon />Mark as {paid === 'Paid' ? 'unpaid' : 'paid'}</DropdownMenuItem>}
        {stage === 'pack' && <DropdownMenuItem className="h-11" onClick={() => can.confirmPickedUp(order, false)}><CheckCheckIcon />Move to Picked up</DropdownMenuItem>}
        {stage !== 'pack' && <DropdownMenuItem className="h-11" onClick={() => can.moveBack(order)}><Undo2Icon />Move back to {stage === 'gone' && order.items.every((r) => r.packed) ? STAGES.ready : STAGES.pack}</DropdownMenuItem>}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

/** The same card at every stage. One main button moves the order on, and the menu moves it back. */
export function OrderCard({ order, leaving, can, showStage }: { order: Order; leaving: boolean; can: Actions; showStage: boolean }) {
  const stage = stageOf(order)
  // While the ring fills, the card stays as it was when the button was pressed.
  const packing = stage === 'pack' ? !leaving : leaving && stage === 'ready'
  const owes = order.paid !== null && order.paid !== 'Paid'
  const main = 'h-auto min-h-11 flex-1 whitespace-normal'
  return (
    <Card data-order={order.customer} data-flip={order.k} className="gap-0 py-0">
      <CardHeader className="flex min-h-14 items-start gap-2.5 py-2.5">
        <Customer name={order.customer} />
        <div className="min-w-0 flex-1">
          <CardTitle className="wrap-anywhere"><h3>{order.customer}</h3></CardTitle>
          {order.phone && <p className="text-sm text-muted-foreground">{order.phone}</p>}
          <div className="flex flex-wrap gap-1.5 not-empty:pt-1.5">
            {showStage && <Badge>{STAGES[stage]}</Badge>}
            {!packing && order.items.some(short) && <Badge variant="destructive">Items missing</Badge>}
            {!packing && order.paid !== null && (order.paid === 'Paid' ? <Done>Paid</Done> : <Todo>{order.paid || 'Payment not recorded'}</Todo>)}
          </div>
        </div>
        <div className="-my-1.5 -mr-3 shrink-0"><More order={order} stage={stage} leaving={leaving} can={can} /></div>
      </CardHeader>
      <CardContent className={packing ? 'px-0' : 'border-t px-0 py-1.5'}>
        {order.items.map((r) => <ItemRow key={r.row} order={order} row={r} ticks={packing ? can : undefined} />)}
      </CardContent>
      {leaving ? <CardFooter className="p-3"><Button className={main} disabled>{stage === 'pack' ? 'Moving back' : 'Confirmed'}</Button></CardFooter>
        : stage === 'pack' ? order.items.some((r) => r.packed || can.held(r)) && (
          <CardFooter className="p-3">
            {order.left.every(can.held) ? <Button className={main} onClick={() => can.confirmPacked(order)}>Confirm packed{order.items.some(short) && ', with items missing'}</Button>
              : order.items[0].missing !== null && <Button variant="outline" className={main} onClick={() => can.runOut(order)}>Can’t pack the rest?</Button>}
          </CardFooter>
        )
        : stage === 'ready' ? (
          <CardFooter className="flex-wrap gap-2 p-3">
            <Button className={main} onClick={() => can.confirmPickedUp(order, owes)}>{owes ? 'Paid and picked up' : 'Confirm picked up'}</Button>
            {owes && <Button variant="outline" className="h-auto min-h-11 whitespace-normal" onClick={() => can.confirmPickedUp(order, false)}>Picked up, not paid</Button>}
          </CardFooter>
        ) : (
          <CardFooter className="min-h-14 flex-wrap justify-between gap-2 px-4 py-1.5">
            <span className="text-muted-foreground">{order.pickedAt ? 'Picked up at ' + order.pickedAt : 'Picked up'}</span>
            {owes && <Button variant="outline" className="h-11" onClick={() => can.setPaid(order, 'Paid')}>Mark as paid</Button>}
          </CardFooter>
        )}
    </Card>
  )
}

/** The part of a folding card that is always on screen. */
function FoldTrigger({ title, note, mark, children }: { title: string; note: string; mark: React.ReactNode; children: React.ReactNode }) {
  return (
    <CollapsibleTrigger render={<Button variant="ghost" className="group/trigger h-auto min-h-14 w-full gap-2 rounded-none px-4 py-2 text-left whitespace-normal" />}>
      {mark}
      <span className="min-w-0 flex-1">
        <span className="block text-base leading-snug wrap-anywhere">{title}</span>
        <span className="block font-normal text-muted-foreground">{note}</span>
      </span>
      {children}
      <ChevronDownIcon className="text-muted-foreground transition-transform group-data-panel-open/trigger:rotate-180" aria-hidden />
    </CollapsibleTrigger>
  )
}

/** How many of one product are ordered, and where they are. Tapping an order in it goes to that order. */
export function TotalCard({ total, goTo, open, setOpen }: { total: Total; goTo: (order: Order) => void; open: boolean; setOpen: (open: boolean) => void }) {
  const left = total.all - total.ready - total.gone - total.missing
  const unclear = total.lines.filter(({ row }) => !num(row.qty) && !row.packed && !row.picked).length
  return (
    <Card data-total={total.name} className="gap-0 py-0">
      <Collapsible open={open} onOpenChange={setOpen}>
        <FoldTrigger title={total.name} note={[total.all + ' ordered', total.ready && total.ready + ' ready', total.gone && total.gone + ' picked up', total.missing && total.missing + ' missing', total.unclear && plural(total.unclear, 'order line') + ' not counted'].filter(Boolean).join(', ')} mark={<Product item={total.name} />}>
          {unclear ? <Badge variant="destructive">Check quantity</Badge> : left ? <Badge>{left} to pack</Badge> : <Done>{total.ready ? 'All packed' : total.gone ? 'All picked up' : 'All missing'}</Done>}
        </FoldTrigger>
        <CollapsibleContent>
          {total.lines.map(({ row, order }) => (
            <Button key={row.row} data-slot="total-line" variant="ghost" className="h-auto min-h-12 w-full gap-2.5 rounded-none border-0 border-t border-border px-4 py-2 text-left text-base font-normal whitespace-normal" onClick={() => goTo(order)}>
              <span className="min-w-6 text-center text-lg font-semibold tabular-nums">{row.qty || '?'}</span>
              <Customer name={order.customer} size="sm" />
              <span className="min-w-0 flex-1 leading-snug wrap-anywhere">{order.customer}<span className="block text-sm text-muted-foreground">{order.time || 'No pickup time'}</span></span>
              {row.picked ? <Done>{STAGES.gone}</Done> : row.packed ? <Done>Packed</Done> : <Todo>{STAGES.pack}</Todo>}
              <ChevronRightIcon className="text-muted-foreground" aria-hidden />
            </Button>
          ))}
        </CollapsibleContent>
      </Collapsible>
    </Card>
  )
}
