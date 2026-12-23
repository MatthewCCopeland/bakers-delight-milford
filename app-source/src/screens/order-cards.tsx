import { ChevronDownIcon, PhoneIcon, TriangleAlertIcon } from 'lucide-react'
import { toast } from 'sonner'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardAction, CardContent, CardFooter, CardHeader, CardTitle } from '@/components/ui/card'
import { Checkbox } from '@/components/ui/checkbox'
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible'
import { Item, ItemContent, ItemMedia } from '@/components/ui/item'
import { Progress } from '@/components/ui/progress'
import type { Field, Row } from '@/lib/google'
import { plural, units, type Order, type Total } from '@/lib/orders'
import { cn } from '@/lib/utils'

/** Ticks rows of one order. `said` is what the Undo message shows. */
export type Act = (order: Order, rows: Row[], field: Field, value: boolean, said?: string) => void

const cardClass = 'gap-0 py-0 text-base'
const Done = ({ children }: { children: string }) => <Badge className="h-7 bg-done-soft px-2.5 text-sm text-done">{children}</Badge>
const Todo = ({ children }: { children: string }) => <Badge className="h-7 bg-warn px-2.5 text-sm text-warn-foreground">{children}</Badge>

function ItemRow({ row, order, act, label }: { row: Row; order: Order; act: Act; label?: string }) {
  const done = row.packed || row.picked
  const onTick = () => {
    if (row.picked) { toast('That item has been picked up. Open the order in Pickup to change it.'); return }
    const last = !row.packed && order.left.length === 1
    act(order, [row], 'packed', !row.packed, last ? order.customer + ' is packed' : undefined)
  }
  return (
    <Item asChild className="min-h-14 cursor-pointer flex-nowrap gap-3 rounded-none border-0 border-t border-border px-4 py-2 text-base select-none has-focus-visible:bg-muted short:min-h-12 short:px-3 short:py-1.5">
      <label data-slot="order-item">
        <Checkbox checked={done} onCheckedChange={onTick} aria-label={`Packed: ${row.qty} ${row.item}, ${order.customer}`}
          className="size-8 rounded-lg border-2 bg-background data-checked:border-done data-checked:bg-done data-checked:text-card dark:data-checked:bg-done [&_svg]:size-5!" />
        <ItemMedia className="min-w-7 text-2xl font-bold tabular-nums">{row.qty}</ItemMedia>
        <ItemContent className="min-w-0 gap-0.5 leading-snug wrap-anywhere">
          <span className={cn(done && 'text-muted-foreground line-through')}>{label ?? row.item}</span>
          {row.notes && <strong>{row.notes}</strong>}
          {row.check && <span className="flex w-fit items-start gap-1.5 rounded-md bg-warn px-2 py-0.5 text-sm font-medium text-warn-foreground"><TriangleAlertIcon className="mt-0.5 size-4 shrink-0" aria-hidden />Check: {row.check}</span>}
        </ItemContent>
      </label>
    </Item>
  )
}

const Call = ({ phone }: { phone: string }) => phone
  ? <Button asChild variant="outline" className="h-12 text-base"><a href={'tel:' + phone.replace(/[^\d+]/g, '')}><PhoneIcon />Call {phone}</a></Button>
  : null

export function PackCard({ order, act }: { order: Order; act: Act }) {
  return (
    <Card data-order={order.customer} className={cardClass}>
      <CardHeader className="min-h-14 content-center items-center px-4 py-1.5 short:min-h-12 short:px-3 short:py-1">
        <CardTitle className="text-xl font-semibold wrap-anywhere"><h3>{order.customer}</h3></CardTitle>
        <CardAction className="row-span-1 self-center">
          {order.gone ? <Done>Picked up</Done> : !order.left.length ? <Done>Packed</Done> : order.left.length > 1 &&
            <Button variant="secondary" className="h-11 px-3.5 text-base" onClick={() => act(order, order.left, 'packed', true, order.customer + ' is packed')}>Pack all</Button>}
        </CardAction>
      </CardHeader>
      <CardContent className="px-0">{order.items.map((r) => <ItemRow key={r.row} row={r} order={order} act={act} />)}</CardContent>
      {order.check && order.phone && <CardFooter className="grid bg-transparent p-3!"><Call phone={order.phone} /></CardFooter>}
    </Card>
  )
}

const triggerClass = 'group/trigger h-auto min-h-16 w-full justify-start gap-3 rounded-none px-4 py-2 text-left text-base font-normal whitespace-normal short:min-h-14 short:px-3 short:py-1.5'
const Chevron = () => <ChevronDownIcon className="size-5 text-muted-foreground transition-transform group-data-[state=open]/trigger:rotate-180 motion-reduce:transition-none" aria-hidden />

export function PickupCard({ order, act, open, setOpen }: { order: Order; act: Act; open: boolean; setOpen: (open: boolean) => void }) {
  const left = order.left.length
  const part = order.items.some((x) => x.picked)
  return (
    <Card data-order={order.customer} className={cardClass}>
      <Collapsible open={open} onOpenChange={setOpen}>
        <CollapsibleTrigger asChild>
          <Button variant="ghost" className={triggerClass}>
            <span className="min-w-0 flex-1">
              <span className="block text-xl leading-snug font-semibold wrap-anywhere">{order.customer}</span>
              <span className="block text-sm text-muted-foreground">{plural(units(order.items), 'item')}{order.phone && ', ' + order.phone}</span>
            </span>
            {order.gone ? <Done>Picked up</Done> : left ? <Todo>{left + ' not packed'}</Todo> : <Done>Ready</Done>}
            <Chevron />
          </Button>
        </CollapsibleTrigger>
        <CollapsibleContent>
          {order.items.map((r) => <ItemRow key={r.row} row={r} order={order} act={act} />)}
          <CardFooter className="grid gap-2 bg-transparent p-3!">
            {order.gone
              ? <Button variant="outline" className="h-13 text-lg" onClick={() => act(order, order.items, 'picked', false, order.customer + ' is back in Waiting')}>Not picked up yet</Button>
              : <Button variant={left ? 'outline' : 'default'} className="h-13 text-lg" onClick={() => act(order, order.items.filter((x) => !x.picked), 'picked', true, order.customer + ' picked up')}>
                  {left ? 'Picked up without ' + plural(left, 'item') : part ? 'Rest picked up' : 'Picked up'}
                </Button>}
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
    <Card data-total={total.name} className={cardClass}>
      <Collapsible open={open} onOpenChange={setOpen}>
        <CollapsibleTrigger asChild>
          <Button variant="ghost" className={triggerClass}>
            <span className="min-w-0 flex-1">
              <span className="block text-lg leading-snug font-semibold wrap-anywhere">{total.name}</span>
              <span className="block text-sm text-muted-foreground">{total.packed} of {total.all} packed</span>
            </span>
            {left ? <Todo>{left + ' left'}</Todo> : <Done>All packed</Done>}
            <Chevron />
          </Button>
        </CollapsibleTrigger>
        <Progress value={total.all ? (total.packed / total.all) * 100 : 0} aria-label={`${total.name} packed`} className="h-1.5 rounded-none [&>*]:bg-done" />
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
