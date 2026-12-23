import { CheckIcon, ChevronDownIcon, PhoneIcon, TriangleAlertIcon } from 'lucide-react'
import { toast } from 'sonner'
import { Badge } from '@/components/ui/badge'
import { Button, buttonVariants } from '@/components/ui/button'
import { Card, CardAction, CardContent, CardFooter, CardHeader, CardTitle } from '@/components/ui/card'
import { Checkbox } from '@/components/ui/checkbox'
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible'
import { Item, ItemContent, ItemMedia } from '@/components/ui/item'
import type { Field, Row, Value } from '@/lib/google'
import { plural, type Order, type Total } from '@/lib/orders'
import { cn } from '@/lib/utils'
import { Customer, Product } from '@/screens/marks'

/** Ticks rows of one order. `said` is what the Undo message shows. */
export type Act = (order: Order, rows: Row[], field: Field, value: Value, said?: string) => void

const Done = ({ children }: { children: string }) => <Badge variant="secondary"><CheckIcon />{children}</Badge>
const Todo = ({ children }: { children: string }) => <Badge variant="outline">{children}</Badge>

const Check = ({ text }: { text: string }) => <Badge variant="destructive" className="h-auto justify-start text-left whitespace-normal"><TriangleAlertIcon aria-hidden />Check: {text}</Badge>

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
      {label ? <Customer name={order.customer} size="sm" /> : <Product item={row.item} className={cn(done && !handover && 'opacity-50')} />}
      <ItemContent className="min-w-0 leading-snug wrap-anywhere">
        <span className={cn(done && !handover && 'text-muted-foreground line-through')}>{label ?? row.item}</span>
        {row.notes && <strong className="font-medium">{row.notes}</strong>}
        {row.check && <Check text={row.check} />}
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
        <CardTitle className="flex min-w-0 items-center gap-2.5 wrap-anywhere"><Customer name={order.customer} /><h3 className="min-w-0">{order.customer}</h3></CardTitle>
        <CardAction className="row-span-1 flex items-center gap-2 self-center">
          {order.gone ? <Done>Picked up</Done> : !order.left.length && <Done>Packed</Done>}
          {leaving && <Ring />}
        </CardAction>
      </CardHeader>
      <CardContent className="px-0">{order.items.map((r) => <ItemRow key={r.row} row={r} order={order} act={act} />)}</CardContent>
      {order.check && order.phone && <CardFooter className="grid"><Call phone={order.phone} /></CardFooter>}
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

/** Shows the payment and changes it with one tap. Only what still needs doing stands out. */
function Payment({ order, act }: { order: Order; act: Act }) {
  const { paid, customer } = order
  if (paid === null) return null
  const to = paid === 'Paid' ? 'Unpaid' : 'Paid'
  return (
    <Button variant={paid === 'Paid' ? 'ghost' : paid === 'Unpaid' ? 'destructive' : 'outline'} className="h-auto min-h-11 max-w-1/2 whitespace-normal" title={'Mark as ' + to.toLowerCase()}
      onClick={() => act(order, order.items, 'paid', to, customer + ' is marked ' + to.toLowerCase())}>
      {paid === 'Paid' && <CheckIcon className="text-muted-foreground" />}{paid || 'Payment not recorded'}
    </Button>
  )
}

/** Everything needed to hand an order over, with nothing to open. A packed and paid order looks quiet. */
export function PickupCard({ order, leaving, act }: { order: Order; leaving: boolean; act: Act }) {
  const left = order.left.length
  const part = order.items.some((x) => x.picked)
  return (
    <Card data-order={order.customer} data-flip={order.k} className="gap-0 py-0">
      <CardHeader className="flex min-h-16 items-center gap-3 py-2">
        <Customer name={order.customer} size="lg" />
        <div className="min-w-0 flex-1">
          <CardTitle className="wrap-anywhere"><h3>{order.customer}</h3></CardTitle>
          <div className="flex flex-wrap items-center gap-x-3">
            {order.phone && <a className="-mt-3 -mb-2.5 flex h-11 w-fit items-center gap-1.5 whitespace-nowrap text-muted-foreground" aria-label={'Call ' + order.phone} href={'tel:' + order.phone.replace(/[^\d+]/g, '')}><PhoneIcon className="size-3.5" aria-hidden />{order.phone}</a>}
            {!order.gone && left > 0 && <Badge variant="destructive">{left} not packed</Badge>}
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          {leaving && <Ring />}
        </div>
      </CardHeader>
      {/* Tick boxes only while something still has to be packed. */}
      <CardContent className={left && !order.gone ? 'px-0' : 'border-t py-2.5'}>
        {left && !order.gone ? order.items.map((r) => <ItemRow key={r.row} row={r} order={order} act={act} handover />) : (
          <ul className="grid gap-1.5 text-base leading-snug">
            {order.items.map((r) => (
              <li key={r.row} className="flex min-h-7 items-center gap-2.5">
                <span className="min-w-6 text-right text-lg font-semibold tabular-nums">{r.qty}</span>
                <Product item={r.item} />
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
        <Payment order={order} act={act} />
        {order.gone && !leaving && <Button variant="outline" className="h-11 w-full" onClick={() => act(order, order.items, 'picked', false, order.customer + ' is back in Waiting')}>Not picked up yet</Button>}
      </CardFooter>
    </Card>
  )
}

export function TotalCard({ total, act, open, setOpen }: { total: Total; act: Act; open: boolean; setOpen: (open: boolean) => void }) {
  const left = total.all - total.packed
  return (
    <Card data-total={total.name} className="gap-0 py-0">
      <Collapsible open={open} onOpenChange={setOpen}>
        <FoldTrigger title={total.name} note={`${total.packed} of ${total.all} packed`} mark={<Product item={total.name} />}>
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
