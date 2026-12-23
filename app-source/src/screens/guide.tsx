import { CheckCheckIcon, ListChecksIcon, PackageXIcon, ShoppingBagIcon, SigmaIcon, Undo2Icon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Item, ItemContent, ItemDescription, ItemGroup, ItemMedia, ItemTitle } from '@/components/ui/item'
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from '@/components/ui/sheet'

const STEPS = [
  { icon: ListChecksIcon, title: 'To pack', text: 'Tick each item as you pack it. Then press Confirm packed.' },
  { icon: ShoppingBagIcon, title: 'Ready', text: 'Find the customer’s order here when they come in. Press the button once they have paid and picked up.' },
  { icon: CheckCheckIcon, title: 'Picked up', text: 'Orders that are done.' },
  { icon: SigmaIcon, title: 'Totals', text: 'How many of each product are left to pack. Tap one to see whose orders it is in.' },
  { icon: PackageXIcon, title: 'Something ran out?', text: 'Tick what you have, then press Can’t pack the rest?' },
  { icon: Undo2Icon, title: 'Made a mistake?', text: 'Press Undo, or use the three dots on the order to edit it or move it back.' },
]
const seen = () => { try { return !!localStorage.getItem('guide') } catch { return true } }
/** Opens by itself once on each device. */
export const guideIsNew = () => !seen()

export function Guide({ close }: { close: () => void }) {
  const done = () => { try { localStorage.setItem('guide', 'seen') } catch { /* it shows again next time */ } close() }
  return (
    <Sheet open onOpenChange={(on) => { if (!on) done() }}>
      <SheetContent id="guide" side="bottom" showCloseButton={false} initialFocus={false} className="mx-auto max-h-[92svh] max-w-lg gap-0 rounded-t-xl pb-[env(safe-area-inset-bottom)]">
        <SheetHeader><SheetTitle>How it works</SheetTitle><SheetDescription>Everyone sees the same list, and it updates by itself.</SheetDescription></SheetHeader>
        <ItemGroup className="gap-0 overflow-y-auto px-4">
          {STEPS.map(({ icon: Icon, title, text }) => (
            <Item key={title} role="listitem" size="xs" className="flex-nowrap items-start px-0 py-2">
              <ItemMedia variant="icon"><Icon aria-hidden /></ItemMedia>
              <ItemContent><ItemTitle>{title}</ItemTitle><ItemDescription className="line-clamp-none text-sm">{text}</ItemDescription></ItemContent>
            </Item>
          ))}
        </ItemGroup>
        <SheetFooter><Button className="h-11" onClick={done}>Got it</Button></SheetFooter>
      </SheetContent>
    </Sheet>
  )
}
