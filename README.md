# Bakers Delight Milford

A small Christmas order board for packing and pickup. It is a static page: staff sign in with Google, and the browser
reads and ticks a Google Sheet directly. Google only answers for accounts the sheet is shared with.

This repository is public, so it must never contain orders, customer details, the sheet's link or a client secret.
The sheet's ID is not here either: it is the part after `#` in the link given to staff.

`app-source/` is the source: React, Tailwind and shadcn/ui. `app-source/src/config.ts` holds the Google OAuth client ID, which is
public by design. Everything on main is public, including `app-source/`, so keep test data out of it too.

`app-source/publish.sh next` builds a copy into `next/` to try first, and `app-source/publish.sh live` replaces the live version.
Then commit and push. To undo a change, revert its commit.

`about.html` and `privacy.html` are the home page and privacy policy that Google's sign-in setup asks for. Edit them in
`app-source/public/`, and keep the policy true when the app changes.
