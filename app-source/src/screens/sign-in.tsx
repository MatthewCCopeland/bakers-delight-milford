import { CircleAlertIcon, FileSpreadsheetIcon, ListChecksIcon, ShieldCheckIcon, UserRoundIcon } from 'lucide-react'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button, buttonVariants } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card'
import { Item, ItemContent, ItemDescription, ItemGroup, ItemMedia, ItemTitle } from '@/components/ui/item'
import { answerOtherSheet, chooseSheet, sheetLink, signIn, type Gate } from '@/lib/google'
import { cn } from '@/lib/utils'

const STEPS = [
  { icon: UserRoundIcon, title: 'Choose your Google account', text: 'It has to be the one the order sheet was shared with. Not sure which? Ask whoever sent you the link.' },
  { icon: ShieldCheckIcon, title: 'Allow access', text: `Google calls this app ${location.host}. Tap Continue.` },
  { icon: FileSpreadsheetIcon, title: 'Pick the Bakers Delight sheet', text: 'Tap the sheet, then confirm. You only do this once.' },
  { icon: ListChecksIcon, title: 'Start on the orders', text: 'You come straight back here, ready to tick.' },
]

/** Google's own button artwork, unaltered, as its branding rules ask. */
function GoogleButton() {
  return (
    <button id="sign-in" data-no-renew className="mx-auto cursor-pointer rounded-md outline-none focus-visible:ring-3 focus-visible:ring-ring/50" onClick={() => signIn()}>
      <picture>
        <source srcSet="./google-dark.png" media="(prefers-color-scheme: dark)" />
        <img src="./google-light.png" alt="Sign in with Google" width="198" height="44" />
      </picture>
    </button>
  )
}

function Problem({ text }: { text?: string }) {
  return text ? <Alert variant="destructive"><CircleAlertIcon /><AlertDescription>{text}</AlertDescription></Alert> : null
}

/** Shown before someone's first sign-in on this phone, so Google's screens are no surprise. */
export function Intro({ problem }: { problem?: string }) {
  return (
    <Card className="mx-auto w-full max-w-sm sideways:grid sideways:max-w-3xl sideways:grid-cols-2 sideways:gap-y-0 sideways:pb-0">
      <CardHeader>
        <CardTitle><h2>Sign in to see the orders</h2></CardTitle>
        <CardDescription>They’re kept in a private Google Sheet. Here’s what will happen:</CardDescription>
      </CardHeader>
      <CardContent className="sideways:col-start-2 sideways:row-span-2 sideways:row-start-1 sideways:pl-0">
        <ItemGroup className="gap-0">
          {STEPS.map(({ icon: Icon, title, text }, i) => (
            <Item key={title} role="listitem" size="xs" className="flex-nowrap px-0">
              <ItemMedia variant="icon"><Icon aria-hidden /></ItemMedia>
              <ItemContent>
                <ItemTitle>{i + 1}. {title}</ItemTitle>
                <ItemDescription className="line-clamp-none wrap-anywhere">{text}</ItemDescription>
              </ItemContent>
            </Item>
          ))}
        </ItemGroup>
      </CardContent>
      <CardFooter className="flex-col items-stretch gap-3 sideways:border-0 sideways:bg-transparent">
        <Problem text={problem} />
        <GoogleButton />
        <p className="text-center text-xs text-muted-foreground text-balance">A private tool for staff at the Milford store. Not an official Bakers Delight website.</p>
        <p className="-my-2 flex justify-center gap-4 text-xs text-muted-foreground">
          {['About', 'Privacy'].map((name) => <a key={name} href={`./${name.toLowerCase()}.html`} className="inline-flex h-11 items-center px-2 underline underline-offset-4">{name}</a>)}
        </p>
      </CardFooter>
    </Card>
  )
}

/** Everything else that stands between someone and the list. The list stays on screen underneath when there is one. */
export function Gatekeeper({ gate }: { gate: Exclude<Gate, { kind: 'first' }> }) {
  const say = {
    renew: { title: 'Quick sign-in needed', text: 'Google asks about once an hour, and orders are hidden until then. Ticks you’ve already made are kept.', button: 'Carry on' },
    choose: { title: 'Pick the order sheet', text: 'You’re signed in. Now choose the account the sheet was shared with, tap the Bakers Delight sheet and confirm. An empty list usually means it’s the wrong account.', button: 'Pick the sheet' },
    stuck: { title: 'Was Google’s list empty?', text: 'That usually means it was a different Google account. Choose the one the order sheet was shared with. To see which one that is, open the sheet: if Google says you need access, it’s the wrong account.', button: 'Choose another account' },
    'no-link': { title: 'Open the full link', text: 'Use the whole link you were sent, so this app knows which order sheet to open.', button: '' },
    'other-sheet': { title: 'This link opens a different order sheet', text: 'This phone already uses another one. Only switch if whoever runs the orders sent you this link.', button: '' },
    setup: { title: 'Setup isn’t finished', text: 'The Google Sheets API is not switched on for this app.', button: '' },
  }[gate.kind]
  return (
    <Card id="gate" className="mx-auto w-full max-w-sm">
      <CardHeader>
        <CardTitle><h2>{say.title}</h2></CardTitle>
        <CardDescription>{say.text}</CardDescription>
      </CardHeader>
      {gate.kind === 'other-sheet' && (
        <CardFooter className="flex-col items-stretch gap-2">
          <Button data-no-renew className="h-11" onClick={() => answerOtherSheet(false)}>Keep my order sheet</Button>
          <Button data-no-renew variant="outline" className="h-11" onClick={() => answerOtherSheet(true)}>Switch to the new one</Button>
        </CardFooter>
      )}
      {say.button && (
        <CardFooter className="flex-col items-stretch gap-2">
          {'problem' in gate && <Problem text={gate.problem} />}
          <Button id="sign-in" data-no-renew className="h-11" onClick={() => (gate.kind === 'stuck' ? chooseSheet() : signIn())}>{say.button}</Button>
          {(gate.kind === 'choose' || gate.kind === 'stuck') && <a href={sheetLink} target="_blank" rel="noopener noreferrer" className={cn(buttonVariants({ variant: 'outline' }), 'h-11')}>Open the sheet to check</a>}
          {gate.kind === 'stuck' && <Button data-no-renew variant="ghost" className="h-11" onClick={() => signIn()}>I did pick the sheet</Button>}
        </CardFooter>
      )}
    </Card>
  )
}

export function Message({ text }: { text: string }) {
  return <Alert role="status"><CircleAlertIcon /><AlertTitle>{text}</AlertTitle></Alert>
}
