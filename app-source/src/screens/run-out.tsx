import { useState } from 'react'
import { XIcon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Field, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Sheet, SheetClose, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import type { Row } from '@/lib/google'
import { num } from '@/lib/cells'
import { NO_ITEM, short, type Order, type Step } from '@/lib/orders'

/** Says how many of each item ran out. The rest of the order can then go ahead. */
export function RunOut({ order, held, close, done }: { order: Order; held: (row: Row) => boolean; close: () => void; done: (steps: Step[], said: string) => void }) {
  const items = order.items.filter((r) => !r.picked)
  // With part of the order ticked, what is left is most likely what ran out.
  const started = order.left.length > 0 && items.some((r) => r.packed || held(r))
  const [missing, setMissing] = useState(() => new Map(items.map((r) => [r.row, String(short(r) || (started && !r.packed && !held(r) ? r.qty : 0))])))
  const count = (r: Row) => Math.min(Math.max(num(missing.get(r.row)!), 0), num(r.qty))
  const all = order.left.length > 0 && items.every((r) => r.packed || count(r) > 0 || (held(r) && !short(r)))
  const save = () => {
    const changed = items.filter((r) => count(r) !== short(r))
    const found = changed.filter((r) => r.packed && count(r) < short(r)) // there is some after all, so it still has to be packed
    close()
    if (!changed.length && !all) return
    done([
      ...changed.map((r): Step => [[r], 'missing', count(r)]),
      ...(found.length ? [[found, 'packed', false] as Step] : []),
      ...(all && !found.length ? [[order.left, 'packed', true] as Step] : []),
    ], all && !found.length ? order.customer + ' is packed, with items missing' : order.customer + ' is updated')
  }
  return (
    <Sheet open onOpenChange={(on) => { if (!on) close() }}>
      <SheetContent id="run-out" side="bottom" showCloseButton={false} initialFocus={false} className="mx-auto max-h-[85svh] max-w-lg gap-0 rounded-t-xl pb-[env(safe-area-inset-bottom)]">
        <SheetHeader className="relative pr-16">
          <SheetTitle>What ran out?</SheetTitle>
          <SheetDescription>Enter how many {order.customer} won’t get. The counter sees it when the order is picked up.</SheetDescription>
          <SheetClose render={<Button variant="ghost" size="icon" className="absolute top-2 right-2 size-11" aria-label="Close" />}><XIcon /></SheetClose>
        </SheetHeader>
        <div className="grid gap-3 overflow-y-auto px-4 pb-2">
          {items.map((r) => (
            <Field key={r.row} orientation="horizontal">
              <FieldLabel htmlFor={'missing-' + r.row} className="min-w-0 flex-1 text-base font-normal wrap-anywhere">{r.item || NO_ITEM}</FieldLabel>
              <Input id={'missing-' + r.row} className="h-11 w-16 shrink-0 text-center text-base md:text-base" inputMode="decimal" autoComplete="off" maxLength={6} value={missing.get(r.row)}
                onFocus={(e) => e.target.select()} onChange={(e) => setMissing(new Map(missing).set(r.row, e.target.value))} />
              <span className="w-12 shrink-0 text-sm text-muted-foreground tabular-nums">of {r.qty}</span>
              <Button variant="outline" className="h-11" aria-label={'All missing: ' + r.item} onClick={() => setMissing(new Map(missing).set(r.row, r.qty))}>All</Button>
            </Field>
          ))}
        </div>
        <SheetFooter><Button className="h-11" onClick={save}>{all ? 'Confirm packed without these' : 'Save'}</Button></SheetFooter>
      </SheetContent>
    </Sheet>
  )
}
