import { CircleAlertIcon, FileSpreadsheetIcon, ListChecksIcon, ShieldCheckIcon, UserRoundIcon } from 'lucide-react'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card'
import { Item, ItemContent, ItemDescription, ItemGroup, ItemMedia, ItemTitle } from '@/components/ui/item'
import { answerOtherSheet, chooseSheet, signIn, type Gate } from '@/lib/google'

const STEPS = [
  { icon: UserRoundIcon, title: 'Choose your Google account', text: 'Use the one the order sheet was shared with.' },
  { icon: ShieldCheckIcon, title: 'Allow access', text: `Google calls this app ${location.host}. Tap Continue.` },
  { icon: FileSpreadsheetIcon, title: 'Pick the Bakers Delight sheet', text: 'Tap the sheet, then confirm. You only do this once.' },
  { icon: ListChecksIcon, title: 'Start on the orders', text: 'You come straight back here, ready to tick.' },
]

/** Google's own button artwork, unaltered, as its branding rules ask. */
function GoogleButton() {
  return (
    <Button id="sign-in" data-no-renew variant="ghost" className="mx-auto h-13 w-fit rounded-md p-0 hover:bg-transparent hover:opacity-90 dark:hover:bg-transparent" onClick={() => signIn()}>
      <picture>
        <source srcSet="./google-dark.png" media="(prefers-color-scheme: dark)" />
        <img src="./google-light.png" alt="Sign in with Google" width="234" height="52" className="h-13 w-auto" />
      </picture>
    </Button>
  )
}

function Problem({ text }: { text?: string }) {
  return text ? <Alert variant="destructive" className="text-base"><CircleAlertIcon /><AlertDescription className="text-base">{text}</AlertDescription></Alert> : null
}

/** Shown before someone's first sign-in on this phone, so Google's screens are no surprise. */
export function Intro({ problem }: { problem?: string }) {
  return (
    <Card className="mx-auto w-full max-w-md gap-4 short:max-w-3xl short:grid short:grid-cols-[2fr_3fr] short:gap-x-2 short:gap-y-3 short:[--card-spacing:--spacing(3)]">
      <CardHeader className="short:self-end">
        <CardTitle className="text-2xl font-semibold text-balance short:text-xl"><h2>Sign in to see the orders</h2></CardTitle>
        <CardDescription className="text-base short:text-sm">They’re kept in a private Google Sheet. Here’s what will happen:</CardDescription>
      </CardHeader>
      <CardContent className="short:col-start-2 short:row-span-2 short:row-start-1 short:pl-0">
        <ItemGroup className="gap-1 short:gap-0">
          {STEPS.map(({ icon: Icon, title, text }, i) => (
            <Item key={title} role="listitem" className="flex-nowrap gap-3 px-0 py-2 short:py-1">
              <ItemMedia className="size-10 self-center rounded-full bg-secondary group-has-data-[slot=item-description]/item:translate-y-0 group-has-data-[slot=item-description]/item:self-center short:size-9"><Icon className="size-5" aria-hidden /></ItemMedia>
              <ItemContent className="gap-0">
                <ItemTitle className="text-base leading-snug">{i + 1}. {title}</ItemTitle>
                <ItemDescription className="line-clamp-none text-sm wrap-anywhere">{text}</ItemDescription>
              </ItemContent>
            </Item>
          ))}
        </ItemGroup>
      </CardContent>
      <CardFooter className="flex-col items-stretch gap-3 border-0 bg-transparent pt-0 pb-(--card-spacing) short:self-start">
        <Problem text={problem} />
        <GoogleButton />
        <p className="text-center text-sm text-muted-foreground text-balance">A private tool for staff at the Milford store. Not an official Bakers Delight website.</p>
      </CardFooter>
    </Card>
  )
}

/** Everything else that stands between someone and the list. The list stays on screen underneath when there is one. */
export function Gatekeeper({ gate }: { gate: Exclude<Gate, { kind: 'first' }> }) {
  const say = {
    renew: { title: 'Quick sign-in needed', text: 'Google asks about once an hour, and orders are hidden until then. Ticks you’ve already made are kept.', button: 'Carry on' },
    choose: { title: 'Pick the order sheet', text: 'You’re signed in. Now tap the Bakers Delight sheet on Google’s next screen and confirm. If it isn’t listed, ask for the sheet to be shared with this Google account.', button: 'Pick the sheet' },
    'no-link': { title: 'Open the full link', text: 'Use the whole link you were sent, so this app knows which order sheet to open.', button: '' },
    'other-sheet': { title: 'This link opens a different order sheet', text: 'This phone already uses another one. Only switch if whoever runs the orders sent you this link.', button: '' },
    setup: { title: 'Setup isn’t finished', text: 'The Google Sheets API is not switched on for this app.', button: '' },
  }[gate.kind]
  return (
    <Card id="gate" className="mx-auto w-full max-w-md short:max-w-3xl short:flex-row short:items-center">
      <CardHeader className="flex-1">
        <CardTitle className="text-xl font-semibold"><h2>{say.title}</h2></CardTitle>
        <CardDescription className="text-base">{say.text}</CardDescription>
      </CardHeader>
      {gate.kind === 'other-sheet' && (
        <CardFooter className="flex-col items-stretch gap-2 border-0 bg-transparent pt-0 pb-(--card-spacing) short:p-(--card-spacing)">
          <Button data-no-renew className="h-13 px-6 text-lg" onClick={() => answerOtherSheet(false)}>Keep my order sheet</Button>
          <Button data-no-renew variant="outline" className="h-13 px-6 text-lg" onClick={() => answerOtherSheet(true)}>Switch to the new one</Button>
        </CardFooter>
      )}
      {say.button && (
        <CardFooter className="flex-col items-stretch gap-3 border-0 bg-transparent pt-0 pb-(--card-spacing) short:p-(--card-spacing)">
          {'problem' in gate && <Problem text={gate.problem} />}
          <Button id="sign-in" data-no-renew className="h-13 px-6 text-lg" onClick={() => signIn()}>{say.button}</Button>
          {gate.kind === 'choose' && <Button data-no-renew variant="ghost" className="h-11 text-base" onClick={() => chooseSheet(true)}>Use another account</Button>}
        </CardFooter>
      )}
    </Card>
  )
}

export function Message({ text }: { text: string }) {
  return (
    <Alert role="status" className="border-transparent bg-warn text-warn-foreground">
      <CircleAlertIcon /><AlertTitle className="line-clamp-none text-base">{text}</AlertTitle>
    </Alert>
  )
}
