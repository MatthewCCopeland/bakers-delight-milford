# Bakers Delight Milford

A small Christmas order board for packing and pickup. It is a static page: staff sign in with Google, and the browser
reads and ticks a Google Sheet directly. Google only answers for accounts the sheet is shared with.

This repository is public, so it must never contain orders, customer details, the sheet's link or a client secret.
The sheet's ID is not here either: it is the part after `#` in the link given to staff.

`config.js` holds the Google OAuth client ID, which is public by design.

`about.html` and `privacy.html` are the home page and privacy policy that Google's sign-in setup asks for. Keep the policy
true when the app changes. `config.js` also chooses how people sign in; see the top of `sheets.js`.

## The shadcn/ui version

`app-source/` is the React, Tailwind and shadcn/ui source. `app-source/publish.sh next` builds it into `next/`, to try beside the live version.
Everything on main is public, including `app-source/`, so keep orders, sheet links and test data out of it.
