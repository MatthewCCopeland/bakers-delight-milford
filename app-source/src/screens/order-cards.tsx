import { CheckIcon, ChevronDownIcon, PhoneIcon, TriangleAlertIcon } from 'lucide-react'
import { toast } from 'sonner'
import { Badge } from '@/components/ui/badge'
import { Button, buttonVariants } from '@/components/ui/button'
import { Card, CardAction, CardContent, CardFooter, CardHeader, CardTitle } from '@/components/ui/card'
import { Checkbox } from '@/components/ui/checkbox'
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible'
import { Item, ItemContent, ItemMedia } from '@/components/ui/item'
import type { Field, Row, Value } from '@/lib/google'
import { plural, units, type Order, type Total } from '@/lib/orders'
import { cn } from '@/lib/utils'

/** Ticks rows of one order. `said` is what the Undo message shows. */
export type Act = (order: Order, rows: Row[], field: Field, value: Value, said?: string) => void

const Done = ({ children }: { children: string }) => <Badge variant="secondary"><CheckIcon />{children}</Badge>
const Todo = ({ children }: { children: string }) => <Badge variant="outline">{children}</Badge>

/** Fills once around while a finished order waits, so there is time to untick a mistake. Then the order moves on. */
const Ring = () => (
  <svg viewBox="0 0 20 20" className="size-5 shrink-0 -rotate-90 fill-none stroke-[3]" role="img" aria-label="Moving on in a moment" data-slot="ring">
    <circle cx="10" cy="10" r="8" className="stroke-border" />
    <circle cx="10" cy="10" r="8" pathLength="100" strokeDasharray="100" className="animate-[ring_2s_linear_both] stroke-foreground" />
  </svg>
)

/** `handover`: at the counter packed items get read out, so they are not struck through. */
function ItemRow({ row, order, act, label, handover }: { row: Row; order: Order; act: Act; label?: string; handover?: boolean }) {
  const done = row.packed || row.picked
  const onTick = () => {
    if (row.picked) { toast('That item has been picked up. Open the order in Pickup to change it.'); return }
    const last = !row.packed && order.left.length === 1
    act(order, [row], 'packed', !row.packed, last ? order.customer + ' is packed. Ready in Pickup' : undefined)
  }
  return (
    <Item render={<label />} data-slot="order-item" className="min-h-12 cursor-pointer flex-nowrap rounded-none border-0 border-t border-border px-4 text-base select-none">
      <Checkbox checked={done} onCheckedChange={onTick} aria-label={`Packed: ${row.qty} ${row.item}, ${order.customer}`} className="size-6 border-muted-foreground [&_svg]:size-4" />
      <ItemMedia className="min-w-6 text-lg font-semibold tabular-nums">{row.qty}</ItemMedia>
      <ItemContent className="min-w-0 leading-snug wrap-anywhere">
        <span className={cn(done && !handover && 'text-muted-foreground line-through')}>{label ?? row.item}</span>
        {row.notes && <strong className="font-medium">{row.notes}</strong>}
        {row.check && <Badge variant="destructive" className="h-auto justify-start text-left whitespace-normal"><TriangleAlertIcon aria-hidden />Check: {row.check}</Badge>}
      </ItemContent>
    </Item>
  )
}

const Call = ({ phone }: { phone: string }) => phone
  ? <a className={cn(buttonVariants({ variant: 'outline' }), 'h-11')} href={'tel:' + phone.replace(/[^\d+]/g, '')}><PhoneIcon />Call {phone}</a>
  : null

export function PackCard({ order, leaving, act }: { order: Order; leaving: boolean; act: Act }) {
  return (
    <Card data-order={order.customer} data-flip={order.k} className="gap-0 py-0">
      <CardHeader className="min-h-14 items-center content-center">
        <CardTitle className="wrap-anywhere"><h3>{order.customer}</h3></CardTitle>
        <CardAction className="row-span-1 flex items-center gap-2 self-center">
          {leaving && <Ring />}
          {order.gone ? <Done>Picked up</Done> : !order.left.length && <Done>Packed</Done>}
        </CardAction>
      </CardHeader>
      <CardContent className="px-0">{order.items.map((r) => <ItemRow key={r.row} row={r} order={order} act={act} />)}</CardContent>
      {order.check && order.phone && <CardFooter className="grid"><Call phone={order.phone} /></CardFooter>}
    </Card>
  )
}

function Payment({ paid }: { paid: string }) {
  if (paid === 'Paid') return <Done>Paid</Done>
  if (paid === 'Unpaid') return <Badge variant="destructive">Unpaid</Badge>
  return <Badge variant="outline" className="h-auto max-w-full whitespace-normal">{paid ? 'Payment: ' + paid : 'Payment not recorded'}</Badge>
}

/** The part of a folding card that is always on screen. */
function FoldTrigger({ title, note, when, extra, children }: { title: string; note: string; when?: string; extra?: React.ReactNode; children: React.ReactNode }) {
  return (
    <CollapsibleTrigger render={<Button variant="ghost" className="group/trigger h-auto min-h-14 w-full gap-2 rounded-none px-4 py-2 text-left whitespace-normal" />}>
      <span className="min-w-0 flex-1">
        <span className="block text-base leading-snug wrap-anywhere">{title}</span>
        <span className="block font-normal text-muted-foreground">{note}</span>
        {when && <span className="block font-normal text-muted-foreground">{when}</span>}
        {extra && <span className="mt-1 flex">{extra}</span>}
      </span>
      {children}
      <ChevronDownIcon className="text-muted-foreground transition-transform group-data-panel-open/trigger:rotate-180" aria-hidden />
    </CollapsibleTrigger>
  )
}

export function PickupCard({ order, leaving, act, open, setOpen }: { order: Order; leaving: boolean; act: Act; open: boolean; setOpen: (open: boolean) => void }) {
  const left = order.left.length
  const part = order.items.some((x) => x.picked)
  return (
    <Card data-order={order.customer} data-flip={order.k} className="gap-0 py-0">
      <Collapsible open={open} onOpenChange={setOpen}>
        <FoldTrigger title={order.customer} note={plural(units(order.items), 'item') + (order.phone && ', ' + order.phone)}
          when={order.gone && order.pickedAt ? 'Picked up at ' + order.pickedAt : ''} extra={order.paid !== null && <Payment paid={order.paid} />}>
          {leaving && <Ring />}
          {order.gone ? <Done>Picked up</Done> : left ? <Todo>{left + ' not packed'}</Todo> : <Done>Ready</Done>}
        </FoldTrigger>
        <CollapsibleContent>
          {order.items.map((r) => <ItemRow key={r.row} row={r} order={order} act={act} handover />)}
          <CardFooter className="grid gap-2">
            {order.gone
              ? <Button variant="outline" className="h-11" onClick={() => act(order, order.items, 'picked', false, order.customer + ' is back in Waiting')}>Not picked up yet</Button>
              : <Button variant={left ? 'outline' : 'default'} className="h-11" onClick={() => act(order, order.items.filter((x) => !x.picked), 'picked', true, order.customer + ' picked up' + (order.paid === 'Unpaid' ? ', still unpaid' : ''))}>
                  {left ? 'Picked up without ' + plural(left, 'item') : part ? 'Rest picked up' : 'Picked up'}
                </Button>}
            {order.paid !== null && (order.paid === 'Paid'
              ? <Button variant="outline" className="h-11" onClick={() => act(order, order.items, 'paid', 'Unpaid', order.customer + ' is marked unpaid')}>Mark as unpaid</Button>
              : <Button variant="outline" className="h-11" onClick={() => act(order, order.items, 'paid', 'Paid', order.customer + ' is marked paid')}>Mark as paid</Button>)}
            <Call phone={order.phone} />
          </CardFooter>
        </CollapsibleContent>
      </Collapsible>
    </Card>
  )
}

export function TotalCard({ total, act, open, setOpen }: { total: Total; act: Act; open: boolean; setOpen: (open: boolean) => void }) {
  const left = total.all - total.packed
  return (
    <Card data-total={total.name} className="gap-0 py-0">
      <Collapsible open={open} onOpenChange={setOpen}>
        <FoldTrigger title={total.name} note={`${total.packed} of ${total.all} packed`}>
          {left ? <Todo>{left + ' left'}</Todo> : <Done>All packed</Done>}
        </FoldTrigger>
        <CollapsibleContent>
          {total.lines.map(({ row, order }, i) => (
            <ItemRow key={row.row} row={row} order={order} act={act}
              label={i && total.lines[i - 1].order === order ? 'Same order' : (order.time || 'No time') + ', ' + order.customer} />
          ))}
        </CollapsibleContent>
      </Collapsible>
    </Card>
  )
}
