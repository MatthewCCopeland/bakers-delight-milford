import { useState } from 'react'
import { CircleAlertIcon, PlusIcon, Trash2Icon, Undo2Icon, XIcon } from 'lucide-react'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Separator } from '@/components/ui/separator'
import { Sheet, SheetClose, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { blankItem, goodQty, isBlank, isChanged, kept, packAgain, saveDraft, whyNotSaved, type Draft, type DraftItem, type Removed } from '@/lib/edit'
import { goodTime, num, readTime } from '@/lib/cells'
import { type Order } from '@/lib/orders'

const tall = 'h-11 text-base md:text-base'

function ItemFields({ item, change, problems }: { item: DraftItem; change: (to: Partial<DraftItem>) => void; problems: boolean }) {
  const id = 'item-' + item.id
  if (item.removed) {
    return (
      <div data-slot="draft-item" className="flex items-center gap-2">
        <span className="min-w-0 flex-1 text-base text-muted-foreground line-through wrap-anywhere">{item.qty} {item.item}</span>
        <Button variant="outline" className="h-11" onClick={() => change({ removed: false })}><Undo2Icon />Keep</Button>
      </div>
    )
  }
  const noItem = problems && !isBlank(item) && !item.item.trim(), badQty = problems && !isBlank(item) && !goodQty(item.qty) && item.qty !== item.from?.qty
  return (
    <div data-slot="draft-item" className="grid grid-cols-[4.5rem_1fr_auto] items-end gap-2">
      <Field data-invalid={badQty}><FieldLabel htmlFor={id + '-qty'}>Quantity</FieldLabel><Input id={id + '-qty'} className={tall} inputMode="decimal" autoComplete="off" maxLength={8} aria-invalid={badQty} value={item.qty} onChange={(e) => change({ qty: e.target.value })} /></Field>
      <Field className="col-span-2" data-invalid={noItem}><FieldLabel htmlFor={id}>Item</FieldLabel><Input id={id} className={tall} list="known-items" autoComplete="off" maxLength={200} aria-invalid={noItem} value={item.item} onChange={(e) => change({ item: e.target.value })} /></Field>
      <Field className="col-span-2"><FieldLabel htmlFor={id + '-notes'}>Notes</FieldLabel><Input id={id + '-notes'} className={tall} autoComplete="off" maxLength={500} placeholder="Such as Sliced" value={item.notes} onChange={(e) => change({ notes: e.target.value })} /></Field>
      <Button variant="ghost" size="icon" className="size-11" aria-label={'Remove ' + (item.item || 'this item')} onClick={() => change({ removed: true })}><Trash2Icon /></Button>
      {noItem && <FieldError className="col-span-3">Type the item’s name.</FieldError>}
      {badQty && <FieldError className="col-span-3">The quantity needs to be a number above 0.</FieldError>}
      {packAgain(item) && <FieldDescription className="col-span-3">This was packed. Saving marks it as not packed, so it gets checked again.</FieldDescription>}
      {item.from?.check && (
        <label className="col-span-3 flex min-h-11 cursor-pointer items-center gap-2 text-sm">
          <Checkbox className="size-6 border-muted-foreground [&_svg]:size-4" checked={item.checked} onCheckedChange={(checked) => change({ checked })} />
          <span><span className="text-destructive">Check: {item.from.check}</span><br />Tick once this is sorted, to clear the note</span>
        </label>
      )}
    </div>
  )
}

/** One form for correcting an order and for adding one. `draft` lives outside, so it survives a quick sign-in halfway. */
export function OrderForm({ draft, setDraft, orders, hasPaid, onSaved }: { draft: Draft; setDraft: (d: Draft | null) => void; orders: Order[]; hasPaid: boolean; onSaved: (said: string, removed: Removed) => void }) {
  const [saving, setSaving] = useState(false)
  const [problems, setProblems] = useState(false)
  const [error, setError] = useState('')
  const [ask, setAsk] = useState<'discard' | 'remove' | 'all' | null>(null)
  const { order } = draft
  const live = kept(draft)
  const removing = draft.items.filter((i) => i.from && i.removed)
  const known = [...new Set(orders.flatMap((o) => o.items).map((r) => r.item))].sort()
  const change = (to: Partial<Draft>) => setDraft({ ...draft, ...to })
  const nameless = !!order && !order.items[0].customer // the list had no name for this one
  const badTime = !!draft.time.trim() && draft.time !== (order?.time ?? '') && !goodTime(readTime(draft.time))
  const good = !badTime && (nameless || !!draft.customer.trim()) && live.length > 0 && live.every((i) => i.item.trim() && (goodQty(i.qty) || i.qty === i.from?.qty))
  const extra = draft.paid === 'Paid' && order?.paid === 'Paid' && live.some((i) => !i.from || num(i.qty) > num(i.from.qty))

  const close = () => { if (saving) return; if (isChanged(draft)) setAsk('discard'); else setDraft(null) }
  const send = async (d: Draft, said: string) => {
    setAsk(null); setSaving(true); setError('')
    try {
      const removed = await saveDraft(d, orders)
      setDraft(null)
      onSaved(said, removed)
    } catch (e) { setError(whyNotSaved(e)) }
    setSaving(false)
  }
  const name = draft.customer.trim() || 'The order'
  const removeAll = () => void send({ ...draft, items: draft.items.map((i) => ({ ...i, removed: true })) }, name + '’s order is removed')
  const saveNow = () => void send(draft, order ? name + '’s order is saved' : name + '’s order is added')
  const save = () => {
    if (order && !live.length) { setAsk('all'); return }
    if (!good) { setProblems(true); return }
    if (order && !isChanged(draft)) { setDraft(null); return }
    if (removing.length) setAsk('remove')
    else saveNow()
  }
  const question = {
    discard: { title: 'Close without saving?', text: 'What you changed here will be lost.', yes: 'Close without saving', act: () => setDraft(null) },
    remove: { title: removing.length === 1 ? 'Remove this item?' : `Remove ${removing.length} items?`, text: `${removing.map((i) => i.from!.qty + ' ' + i.from!.item).join(', ')} will be taken off ${name}’s order.`, yes: 'Remove and save', act: saveNow },
    all: { title: 'Remove the whole order?', text: `${name}’s order will be taken off the list, with everything in it.`, yes: 'Remove order', act: removeAll },
  }[ask ?? 'discard']

  return (
    <Sheet open onOpenChange={(on) => { if (!on) close() }}>
      <SheetContent id="order-form" showCloseButton={false} initialFocus={!order} className="gap-0 pt-[env(safe-area-inset-top)] pr-[env(safe-area-inset-right)] data-[side=right]:w-full data-[side=right]:sm:max-w-md">
        <SheetHeader className="relative border-b pr-16">
          <SheetTitle>{order ? 'Edit order' : 'Add order'}</SheetTitle>
          <SheetDescription>{order ? 'Changes are saved to the Google Sheet.' : 'The order is added to the Google Sheet.'}</SheetDescription>
          <SheetClose render={<Button variant="ghost" size="icon" className="absolute top-2 right-2 size-11" aria-label="Close" />}><XIcon /></SheetClose>
        </SheetHeader>
        <FieldGroup className="flex-1 gap-4 overflow-y-auto p-4" inert={saving}>
          <Field data-invalid={problems && !nameless && !draft.customer.trim()}>
            <FieldLabel htmlFor="customer">Name</FieldLabel>
            <Input id="customer" className={tall} autoComplete="off" maxLength={200} aria-invalid={problems && !nameless && !draft.customer.trim()} value={draft.customer} onChange={(e) => change({ customer: e.target.value })} />
            {problems && !nameless && !draft.customer.trim() && <FieldError>Type the customer’s name.</FieldError>}
          </Field>
          <div className="grid grid-cols-2 gap-2">
            <Field data-invalid={problems && badTime}><FieldLabel htmlFor="time">Pickup time</FieldLabel><Input id="time" className={tall} list="known-times" autoComplete="off" maxLength={40} aria-invalid={problems && badTime} placeholder="9:30 am" value={draft.time} onChange={(e) => change({ time: e.target.value })} onBlur={() => change({ time: draft.time === (order?.time ?? '') ? draft.time : readTime(draft.time) })} /></Field>
            <Field><FieldLabel htmlFor="phone">Phone</FieldLabel><Input id="phone" type="tel" className={tall} autoComplete="off" maxLength={40} value={draft.phone} onChange={(e) => change({ phone: e.target.value })} /></Field>
            {problems && badTime && <FieldError className="col-span-2">Type a time such as 9:30 am, or a word such as Morning.</FieldError>}
          </div>
          {hasPaid && (
            <Field>
              <FieldLabel>Payment</FieldLabel>
              <ToggleGroup variant="outline" aria-label="Payment" value={[draft.paid || 'none']} onValueChange={([v]) => v && change({ paid: v === 'none' ? '' : v })}>
                <ToggleGroupItem value="Paid" className="h-11">Paid</ToggleGroupItem>
                <ToggleGroupItem value="Unpaid" className="h-11">Unpaid</ToggleGroupItem>
                <ToggleGroupItem value="none" className="h-11">Not recorded</ToggleGroupItem>
              </ToggleGroup>
              {extra && <FieldDescription>This order is marked as paid. Check that the extra has been paid for too.</FieldDescription>}
            </Field>
          )}
          {draft.items.map((item) => (
            <div key={item.id} className="grid gap-4">
              <Separator />
              <ItemFields item={item} problems={problems} change={(to) => change({
                items: to.removed && !item.from ? draft.items.filter((i) => i !== item) : draft.items.map((i) => (i === item ? { ...i, ...to } : i)),
              })} />
            </div>
          ))}
          {problems && !live.length && <FieldError>Add at least one item.</FieldError>}
          <Button variant="outline" className="h-11" onClick={() => change({ items: [...draft.items, blankItem()] })}><PlusIcon />Add item</Button>
          {order && <Button variant="destructive" className="h-11" onClick={() => setAsk('all')}><Trash2Icon />Remove order</Button>}
          <datalist id="known-times">{['Morning', 'Mid morning', 'Midday', 'Afternoon'].map((k) => <option key={k} value={k} />)}</datalist>
          <datalist id="known-items">{known.map((k) => <option key={k} value={k} />)}</datalist>
        </FieldGroup>
        <SheetFooter className="border-t pb-[max(1rem,env(safe-area-inset-bottom))]">
          {error && <Alert variant="destructive"><CircleAlertIcon /><AlertDescription>{error}</AlertDescription></Alert>}
          <Button className="h-11" disabled={saving} onClick={save}>{saving ? 'Saving…' : order ? 'Save' : 'Add order'}</Button>
        </SheetFooter>
      </SheetContent>
      <AlertDialog open={!!ask} onOpenChange={(on) => { if (!on) setAsk(null) }}>
        <AlertDialogContent>
          <AlertDialogHeader><AlertDialogTitle>{question.title}</AlertDialogTitle><AlertDialogDescription>{question.text}</AlertDialogDescription></AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="h-11">Go back</AlertDialogCancel>
            <AlertDialogAction variant="destructive" className="h-11" onClick={question.act}>{question.yes}</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Sheet>
  )
}
