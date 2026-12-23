import { useEffect, useState } from 'react'
import { XIcon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Sheet, SheetClose, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import { Skeleton } from '@/components/ui/skeleton'
import { getPaper } from '@/lib/google'
import type { Order } from '@/lib/orders'

/** The handwriting an order was typed in from. The picture is only held while this is open. */
export function Paper({ order, close }: { order: Order; close: () => void }) {
  const [pictures, setPictures] = useState<(string | null)[] | null>(null)
  const [failed, setFailed] = useState(false)
  const [large, setLarge] = useState(false)
  const ids = order.papers.join()
  useEffect(() => {
    let here = true
    Promise.all(ids.split(',').map(getPaper)).then((all) => { if (here) setPictures(all) }, () => { if (here) setFailed(true) })
    return () => { here = false }
  }, [ids])
  const found = pictures?.filter((x) => x !== null)
  return (
    <Sheet open onOpenChange={(on) => { if (!on) close() }}>
      <SheetContent id="paper" side="bottom" showCloseButton={false} initialFocus={false} className="mx-auto max-h-[92svh] max-w-3xl gap-0 rounded-t-xl pb-[env(safe-area-inset-bottom)]">
        <SheetHeader className="relative pr-16">
          <SheetTitle className="wrap-anywhere">{order.customer} on paper</SheetTitle>
          <SheetDescription>{failed ? 'The picture didn’t load. Check the internet connection and try again.' : found && !found.length ? 'There is no picture of this order.' : 'Tap the picture to make it larger or smaller.'}</SheetDescription>
          <SheetClose render={<Button variant="ghost" size="icon" className="absolute top-2 right-2 size-11" aria-label="Close" />}><XIcon /></SheetClose>
        </SheetHeader>
        <div className="grid gap-2 overflow-auto px-4 pb-4">
          {!found && !failed && <Skeleton className="h-40" />}
          {found?.map((src) => (
            <button key={src} type="button" aria-label={large ? 'Make smaller' : 'Make larger'} className={large ? 'w-[250%] cursor-zoom-out' : 'cursor-zoom-in'} onClick={() => setLarge(!large)}>
              <img src={src} alt={'The handwritten order for ' + order.customer} className="w-full rounded-md" />
            </button>
          ))}
        </div>
      </SheetContent>
    </Sheet>
  )
}
