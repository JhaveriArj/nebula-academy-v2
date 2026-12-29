# Privacy audit: what the built site sends, and where

Kids use this site, so it is treated as child-directed under COPPA principles: collect nothing,
set no cookies, load no third-party scripts or fonts, keep progress on the device. This file
records how that was checked, so it can be checked again.

## How to re-run it

`npm run build`, then `npm run test:privacy`. It opens every page in Chrome and fails on a request to
another address, a cookie, an unexpected saved name, a box to type personal details in, or anything
left after Clear everything. GitHub runs it on every pull request. `SITE=https://www.nebula-academy.app/
npm run test:privacy` checks the live site. By hand:

1. `npm run build`.
2. `npx vite preview --port 5200`.
3. In a fresh browser profile, open every route (`#/`, `#/learn`, two lessons, `#/drive`, `#/progress`,
   `#/mentor`, a mentor sheet, `#/about`), scroll the home page to the end,
   run lesson 1, and record every request, cookie and storage key.

## Counting lessons, 2026-12-29

The lesson counter is the one thing that is sent without a button for it. [COUNTING.md](COUNTING.md) has all of it, and
`src/count/lines.ts` is every line that can be sent. How it is checked: `npm run test:privacy` shows this build to
Chrome as if it were the live site, runs a lesson, and fails if anything is asked of any address but the counter's, or
anything but one known line goes out. `npm run test:count` compares every total with what two browsers really did.

## Online friend, 2026-12-27

The other part that talks to a server of ours. It is off, and its button hidden, while `src/net/server.json` has no
address. What it sends is listed on the Privacy page and defined in `src/net/talk.ts` and `src/net/wire.ts`. How it was
checked: `npm run test:privacy` opens every page, including Play and a link with a code in it, and allows no outside
address at all. `npm run test:online` reads what two real browsers send in a match and fails if there is any Java in it.

## Result, 2026-12-25

18 pages of the redesign, in a clean Chrome, with a lesson run and the arena and the booth opened: 132
requests, all to this site. No cookies, no sessionStorage. localStorage holds `nebula.progress.v2`
and `nebula.arena.v1` (arena settings, best scores and edited arena code). If a saved progress can no longer be
read, a copy of it is kept as `nebula.progress.unread`, and Clear everything removes that too. The booth page, and only that
page, adds a service worker, which keeps a copy of the site for bad Wi-Fi.

## Result, 2026-11-12, the older site

Before: every page load fetched two stylesheets from `fonts.googleapis.com` and three font files
from `fonts.gstatic.com`. That sends the visitor's IP address, browser and the page's address to
Google on every visit. Fixed by serving the three faces from `public/fonts/` (OFL licences beside
them).

After, on every route:

| Goes to | What | When |
|---|---|---|
| this site only | the page, its scripts, one stylesheet, images, 3 font files | every visit |
| nobody else | nothing | never |

- Cookies: none. sessionStorage: none. Service workers: none. No analytics, no third-party script,
  no font or image from another origin.
- localStorage, on this device only: `nebula.progress.v2` (passed lessons, drafts of code, display
  settings; exported and imported as a file from Progress).
  Older versions had class codes. Their two keys, `nebula-class-v1` and `nebula-mentor-classes-v1`, are
  removed when the site opens.

