# Security review

What Nebula is, for an attacker: a static site (HTML, CSS, JavaScript and art) on Vercel, with
no accounts, no cookies and no logins. Kids' progress is in their own browser. Two things are
sent anywhere. One is a count of lessons, to a small program at Cloudflare
([COUNTING.md](COUNTING.md)). The other is a match with an online friend, which goes through a small program at
Cloudflare ([ONLINE.md](ONLINE.md) has its rules and what each one stops). That part is off while the
address in `src/net/server.json` is empty. Headers are in
[SECURITY-HEADERS.md](SECURITY-HEADERS.md).

Reviewed 2026-11-14 against a list of well-known attacks. "Does not apply" means the thing the
attack needs is not there, not that it was waved away.

| Attack | Where it could land | Status |
|---|---|---|
| Prototype pollution | Loading a progress file, `localStorage` | **Not possible.** `normalise` copies only known fields and known lesson ids into new objects, so `__proto__` and `constructor` keys go nowhere (tests in `progress-mode.test.ts`). Files over 5 MB are refused, and only real timestamps are kept. |
| HTML or template injection (XSS) | Lesson Markdown, saved files | **Not possible.** Text from a file is always set with `textContent`; Markdown is escaped before formatting and links are limited to `https:`, `#` and relative paths; the CSP allows no inline script except hashed build scripts. |
| ReDoS (slow regular expressions) | Regexes run on a kid's code | **Checked.** No regex has nested repetition; 200,000-character hostile pastes run in milliseconds. The fuzz turned up a different crash (thousands of nested brackets, or a 50,000-term sum, overflowed the parser's stack). **Fixed**: those now get a message instead of a dead Run button. |
| SAML bypass, nOAuth email spoofing, 2FA code replay | Sign-in | **Do not apply.** There is no sign-in of any kind: no SSO, no OAuth, no email, no 2FA. |
| XXE (XML external entities) | XML parsing | **Does not apply.** Nothing parses XML. SVG art is static files, never parsed from user input. |
| Padding oracle | Encryption | **Does not apply.** Nebula decrypts nothing. |
| HTTP request smuggling, HTTP/2 Rapid Reset | Web servers | **Do not apply to our code.** Vercel, GitHub and Cloudflare answer the requests. Our own server program only sees finished ones. |
| Web cache poisoning | Vercel's CDN | **Not exploitable.** Every response is a fixed file; nothing reflects a header or query into a page, and only content-hashed `/assets/*` are cached long. |
| WebSocket hijacking | WebSockets | **Handled.** One screen opens a WebSocket. The server refuses any page that is not ours (`Origin`), there is no cookie to ride on, and the CSP's `connect-src` allows this site and that one address. A script outside a browser can fake its origin, so every limit in ONLINE.md also holds without it. |
| Messages from the other player | An online match | **Treated as hostile, twice.** The server and the browser both read each message with the same strict reader: known fields, known ids and numbers inside their limits are copied into a new object, and all else ends the room. No text from a player exists, so there is nothing to put into a page. Tests are in `online-room.test.ts` and `online-wire.test.ts`. |
| False counts | The lesson counter | **Slowed, not stopped.** It takes only lines our site can write, from our own address, 90 of the same an hour from one place. A script outside a browser can fake its origin, so somebody could still add false counts slowly. The totals are for learning which lessons work, not for proof. |
| Reading my numbers | The private page | **Handled.** One long key, kept as a Cloudflare secret and in no file. It is compared in constant time, and one place gets 10 wrong tries an hour. The page has no script and changes nothing. |
| Guessing a code | An online match | **Not worth trying.** There are about 887 million codes. A code lives 10 minutes, lets in one person and says the same thing whether it is wrong, used or over. One address gets 12 tries a minute. |

