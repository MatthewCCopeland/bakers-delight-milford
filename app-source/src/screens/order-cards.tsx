import { BanknoteXIcon, CheckIcon, ChevronDownIcon, ChevronRightIcon, EllipsisVerticalIcon, PencilIcon, PhoneIcon, TriangleAlertIcon } from 'lucide-react'
import { toast } from 'sonner'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardAction, CardContent, CardFooter, CardHeader, CardTitle } from '@/components/ui/card'
import { Checkbox } from '@/components/ui/checkbox'
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { Item, ItemContent, ItemMedia } from '@/components/ui/item'
import type { Field, Row, Value } from '@/lib/google'
import { plural, type Order, type Total } from '@/lib/orders'
import { cn } from '@/lib/utils'
import { Customer, Product } from '@/screens/marks'

/** Ticks rows of one order. `said` is what the Undo message shows. */
export type Act = (order: Order, rows: Row[], field: Field, value: Value, said?: string) => void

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

/** `handover`: at the counter packed items get read out, so they are not struck through. */
function ItemRow({ row, order, act, held, handover }: { row: Row; order: Order; act: Act; held?: boolean; handover?: boolean }) {
  const done = row.packed || row.picked || held
  const onTick = () => {
    if (row.picked) {
      if (handover) act(order, [row], 'picked', false, row.item + ' is not picked up')
      else toast('That item has been picked up. Change it in Pickup.')
      return
    }
    act(order, [row], 'packed', !done)
  }
  return (
    <Item render={<label />} data-slot="order-item" className="min-h-13 cursor-pointer flex-nowrap gap-3 rounded-none border-0 border-t border-border px-4 py-3 text-base select-none">
      <Checkbox checked={done} onCheckedChange={onTick} aria-label={`Packed: ${row.qty} ${row.item}, ${order.customer}`} className="size-6 border-muted-foreground [&_svg]:size-4" />
      <ItemMedia className="min-w-8 text-base font-semibold tabular-nums">{row.qty}</ItemMedia>
      <ItemContent className="min-w-0 leading-snug wrap-anywhere">
        <span className={cn(done && !handover && 'text-muted-foreground line-through')}>{row.item}</span>
        {row.notes && <strong className="font-medium">{row.notes}</strong>}
        {row.check && <Check text={row.check} />}
      </ItemContent>
    </Item>
  )
}

/** An order with everything ticked stays put until someone confirms it, however long that takes. */
type Confirming = { held: (row: Row) => boolean; confirm: (order: Order) => void }
const allTicked = (order: Order, held: Confirming['held']) => order.left.length > 0 && order.left.every(held)

/** Everything that is needed less often. The ring takes its place while the order moves on. */
function More({ order, act, leaving, edit }: { order: Order; act: Act; leaving: boolean; edit?: () => void }) {
  if (leaving) return <span className="grid size-11 place-items-center"><Ring /></span>
  const { customer, phone, paid } = order
  if (!phone && paid !== 'Paid' && !edit) return null
  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button variant="ghost" size="icon" className="size-11" aria-label={'More for ' + customer} />}><EllipsisVerticalIcon /></DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-auto min-w-48">
        {edit && <DropdownMenuItem className="h-11" onClick={edit}><PencilIcon />Edit order</DropdownMenuItem>}
        {phone && <DropdownMenuItem className="h-11" render={<a href={'tel:' + phone.replace(/[^\d+]/g, '')} />}><PhoneIcon />Call {phone}</DropdownMenuItem>}
        {paid === 'Paid' && <DropdownMenuItem className="h-11" onClick={() => act(order, order.items, 'paid', 'Unpaid', customer + ' is marked unpaid')}><BanknoteXIcon />Mark as unpaid</DropdownMenuItem>}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

export function PackCard({ order, leaving, act, held, confirm, edit }: { order: Order; leaving: boolean; act: Act; edit?: () => void } & Confirming) {
  return (
    <Card data-order={order.customer} data-flip={order.k} className="gap-0 py-0">
      <CardHeader className="min-h-14 items-center content-center">
        <CardTitle className="flex min-w-0 items-center gap-2.5 wrap-anywhere"><Customer name={order.customer} /><h3 className="min-w-0">{order.customer}</h3></CardTitle>
        <CardAction className="row-span-1 -mr-3 flex items-center gap-2 self-center">
          {order.gone ? <Done>Picked up</Done> : !order.left.length && <Done>Packed</Done>}
          <More order={order} act={act} leaving={leaving} edit={edit} />
        </CardAction>
      </CardHeader>
      <CardContent className="px-0">{order.items.map((r) => <ItemRow key={r.row} row={r} order={order} act={act} held={held(r)} />)}</CardContent>
      {(allTicked(order, held) || (leaving && !order.left.length)) && (
        <CardFooter className="p-3"><Button className="h-11 flex-1" disabled={leaving} onClick={() => confirm(order)}>{leaving ? 'Confirmed' : 'Confirm packed'}</Button></CardFooter>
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

/** What the sheet says about payment. Most orders are paid at pickup, so an unpaid one is not a warning. */
const PaidBadge = ({ paid }: { paid: string | null }) => paid === null ? null : paid === 'Paid' ? <Done>Paid</Done> : <Todo>{paid || 'Payment not recorded'}</Todo>

/** Everything needed to hand an order over, with nothing to open. Every step can be taken back from the same card. */
export function PickupCard({ order, leaving, act, edit }: { order: Order; leaving: boolean; act: Act; edit?: () => void }) {
  const left = order.left.length
  const part = order.items.some((x) => x.picked)
  return (
    <Card data-order={order.customer} data-flip={order.k} className="gap-0 py-0">
      <CardHeader className="flex min-h-16 items-start gap-2.5 py-2.5">
        <Customer name={order.customer} />
        <div className="min-w-0 flex-1">
          <CardTitle className="wrap-anywhere"><h3>{order.customer}</h3></CardTitle>
          {order.phone && <p className="text-sm text-muted-foreground">{order.phone}</p>}
          <div className="flex flex-wrap gap-1.5 not-empty:pt-1.5">
            {!order.gone && left > 0 && <Badge variant="destructive">{left} not packed</Badge>}
            <PaidBadge paid={order.paid} />
          </div>
        </div>
        <div className="-my-1.5 -mr-3 shrink-0">
          <More order={order} act={act} leaving={leaving} edit={edit} />
        </div>
      </CardHeader>
      <CardContent className={order.gone ? 'border-t py-2.5' : 'px-0'}>
        {!order.gone ? order.items.map((r) => <ItemRow key={r.row} row={r} order={order} act={act} handover />) : (
          <ul className="grid gap-1.5 text-base leading-snug">
            {order.items.map((r) => (
              <li key={r.row} className="flex gap-3">
                <span className="min-w-8 text-center font-semibold tabular-nums">{r.qty}</span>
                <span className="min-w-0 wrap-anywhere">{r.item}{r.notes && <strong className="block font-medium">{r.notes}</strong>}{r.check && <Check text={r.check} />}</span>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
      <CardFooter className="flex-wrap gap-2 p-3">
        {/* Once it is picked up, words take the button's place, so a double tap can't undo it. */}
        {order.gone ? <span className="flex min-h-11 flex-1 items-center text-muted-foreground">{order.pickedAt ? 'Picked up at ' + order.pickedAt : 'Picked up'}</span> : (
          <Button variant={left ? 'outline' : 'default'} className="h-auto min-h-11 flex-1 whitespace-normal" onClick={() => act(order, order.items.filter((x) => !x.picked), 'picked', true, order.customer + ' picked up' + (order.paid === 'Unpaid' ? ', still unpaid' : ''))}>
            {left ? 'Picked up without ' + plural(left, 'item') : part ? 'Rest picked up' : 'Picked up'}
          </Button>
        )}
        {order.paid !== null && order.paid !== 'Paid' && (
          <Button variant="outline" className="h-11" onClick={() => act(order, order.items, 'paid', 'Paid', order.customer + ' is marked paid')}>Mark as paid</Button>
        )}
        {order.gone && !leaving && <Button variant="outline" className="h-11" onClick={() => act(order, order.items, 'picked', false, order.customer + ' is back in Waiting')}>Not picked up yet</Button>}
      </CardFooter>
    </Card>
  )
}

/** How many of one product are ordered, and where they are. Tapping an order in it goes to that order. */
export function TotalCard({ total, goTo, open, setOpen }: { total: Total; goTo: (order: Order) => void; open: boolean; setOpen: (open: boolean) => void }) {
  const left = total.all - total.ready - total.gone
  return (
    <Card data-total={total.name} className="gap-0 py-0">
      <Collapsible open={open} onOpenChange={setOpen}>
        <FoldTrigger title={total.name} note={[total.all + ' ordered', total.ready && total.ready + ' ready', total.gone && total.gone + ' picked up'].filter(Boolean).join(', ')} mark={<Product item={total.name} />}>
          {left ? <Badge>{left} to pack</Badge> : <Done>{total.ready ? 'All packed' : 'All picked up'}</Done>}
        </FoldTrigger>
        <CollapsibleContent>
          {total.lines.map(({ row, order }) => (
            <Button key={row.row} data-slot="total-line" variant="ghost" className="h-auto min-h-12 w-full gap-2.5 rounded-none border-0 border-t border-border px-4 py-2 text-left text-base font-normal whitespace-normal" onClick={() => goTo(order)}>
              <span className="min-w-6 text-center text-lg font-semibold tabular-nums">{row.qty}</span>
              <Customer name={order.customer} size="sm" />
              <span className="min-w-0 flex-1 leading-snug wrap-anywhere">{order.customer}<span className="block text-sm text-muted-foreground">{order.time || 'No pickup time'}</span></span>
              {row.picked ? <Done>Picked up</Done> : row.packed ? <Done>Packed</Done> : <Todo>To pack</Todo>}
              <ChevronRightIcon className="text-muted-foreground" aria-hidden />
            </Button>
          ))}
        </CollapsibleContent>
      </Collapsible>
    </Card>
  )
}
