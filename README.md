# Bakers Delight Milford

A small Christmas order board for packing and pickup. It is a static page: staff sign in with Google, and the browser
reads and ticks a Google Sheet directly. Google only answers for accounts the sheet is shared with.

This repository is public, so it must never contain orders, customer details, the sheet's link or a client secret.
The sheet's ID is not here either: it is the part after `#` in the link given to staff.

`config.js` holds the Google OAuth client ID, which is public by design.
