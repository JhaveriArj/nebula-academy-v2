# Online friend: how two computers play one match

Two people who know each other play 1v1 from two computers. One makes a 6-character code, the other puts it in. There
are no accounts, names, chat, voice, lists or strangers. **It is on** since December 28, 2026. With no address in `src/net/server.json` it is off: the
button is hidden, and a link with a code in it says that online matches are not open.

## Who does what

- **The first browser runs the match** (`src/net/host.ts`). It is the same match two people play at one computer. Only
  the second player's controls come from the network. Scores and physics are not touched.
- **The second browser shows it** (`src/net/guest.ts`), about a tenth of a second late. Its own robot cannot wait, so it
  also drives there at once, in a small world with the same field and the same preset. When the match says where the
  robot really was at some moment, the difference is moved in over about an eighth of a second.
- **The server passes messages** (`server/`). It is a Cloudflare Worker with one Durable Object for each room. It knows
  the two roles, checks each message, and forgets everything when the room closes. Each browser talks only to it, so
  neither one is ever sent the other's internet address.
- Twenty-five times a second the match goes one way (under 900 bytes) and the controls go the other way (under 260).
  Each message with controls repeats the last ones, so a lost message costs nothing. `src/net/wire.ts` is the format.
- Everything slower (`src/net/talk.ts`) is said again every half second: robot, presets, Ready, which game, who won, and
  the last picture sent.

A freeze on the wire, a hidden page or a dropped connection stops the match for both for up to 15 seconds. After that
it ends, and nobody loses.

## Showdown online

`src/net/showdown.ts` has both ends. The first browser runs the game, 60 times a second, and thirty times a second sends
where everything is (under 900 bytes) with the last 24 things that happened. The second shows that a little late. It moves
its own robot at once with the same `drive()` as the game, and each time word comes it starts from there and plays its own
later presses again. A whole best of three is one game to the server. Each player has a camera of their own.

There is no slow motion or freeze online, because the two games must keep the same time.

**The server did not have to change.** It passes on only words it knows, so Showdown uses words that were there before: the
kind is `arcade`, the robot is one of the four driving presets, and the feel is one of the five auto presets. `pickFor()`
writes them and `fighterOf()` and `feelOf()` read them.

A preview address is not in `SITES`, so an online match is refused there. `npm run test:online` plays one on this computer.

## What it will not do

| Rule | Where |
|---|---|
| Only our own site may connect | `Origin` list, `SITES` in `server/wrangler.jsonc` |
| 6 new rooms and 12 tries at a code a minute for one address, 30 new rooms a minute for everybody | `server/src/door.ts` counts exactly, in memory, for a minute, and counts a whole home as one. The `ratelimits` in `wrangler.jsonc` stand in front of it. They are loose: on the real server they let about 80 quick guesses through. |
| A code lets in one friend, once, and dies after 10 minutes. A wrong, used and old code get the same answer. | `server/src/room.ts` |
| A room ends after 10 quiet minutes, 40 minutes in all, or when either player leaves. Rematches happen inside it. | `room.ts` |
| Coming back needs a secret key that only that browser was given | `room.ts` |
| A message is at most 1,300 letters or 1,800 bytes, 45 a second, with room for a burst of 220 | `LIMITS` in `talk.ts` |
| Each message is read strictly and written out again from its known parts. Anything else ends the room. | `readTalk` in `talk.ts`, on the server and in the browser |
| No text from a player exists in any message. Presets go by id, so Java is never sent, and your own presets are not offered. | `talk.ts` |
| No logs, no database, nothing on disk | `observability` is off, and storage is never used |

The player whose browser runs the match could cheat by changing the page. That is between two friends, and the server
does not try to stop it.

## Trying it on one computer

No account is needed. Run `npm install` in `server/` once, then `npm run test:online`. It starts the server program,
builds the site to talk to it, and plays Showdown in two real Chromes at 50, 100 and 200 ms each way with 2% of messages
lost. To play by hand:

    cd server && npx wrangler dev --port 8787 --var SITES:http://localhost:5173
    VITE_ONLINE=ws://localhost:8787 npx vite --port 5173

## Turning it on

1. A parent makes a free Cloudflare account. Do not add a card. Keep the free plan: when its daily limit is reached it
   stops, and costs nothing.
2. In `server/`: `npx wrangler login` (it opens the browser), then `npx wrangler deploy`. It prints an address that ends
   in `.workers.dev`.
3. Put that address in `src/net/server.json` with `wss://` in front, and add it after `connect-src 'self'` in
   `vercel.json`. In `content/privacy.md` take out "This part is not open yet. This is how it will work."
   `tests/online-off.test.ts` fails until all three agree.
4. `npm run check`, publish, and play one match from two different homes.

After a change in `server/`, run `npx wrangler deploy` there again. `npm run test:online -- live` plays one match through the
real server, with the build in this folder shown as if it were the real site.

**Turning it off:** empty the address again, or delete the Worker in the Cloudflare dashboard. The site then says that
the server did not answer, and everything else works.

**How much the free plan holds.** By its numbers in December 2026 (100,000 requests a day, with 20 incoming messages counted
as one), a 3 minute match uses about 500 requests. That is about 200 matches a day. This was worked out, not measured.
