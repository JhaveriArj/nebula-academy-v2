# Security review

What Nebula is, for an attacker: a static site (HTML, CSS, JavaScript and art) on Vercel, with
no server code of its own, no accounts, no cookies and no logins. Kids' progress is in their own
browser. The one thing with a server is optional mentor class codes: eight Postgres functions on
Supabase, called over HTTPS with the public anon key ([CLASSES.md](CLASSES.md)). They are switched
off for launch, and the site does not call them. Headers are in
[SECURITY-HEADERS.md](SECURITY-HEADERS.md).

Reviewed 2026-11-14 against a list of well-known attacks. "Does not apply" means the thing the
attack needs is not there, not that it was waved away.

| Attack | Where it could land | Status |
|---|---|---|
| Password or code guessing | `nebula_create_class` (mentor password), `nebula_join_class` (class code) | **Fixed.** Throttled in the database: 10 wrong passwords or 100 unknown codes per 10 minutes, then every try is refused for the rest of the window. |
| GraphQL aliases (many guesses in one request) | Supabase's `/graphql/v1` | **Does not apply.** `pg_graphql` is not installed on the project. The throttle counts each guess in the database, so batching cannot get round it however the requests arrive. |
| Spoofed IP header (`X-Forwarded-For`) to dodge limits | The throttle | **Does not apply.** The throttle is one global count and reads no header. |
| Unicode look-alikes, invisible characters ("unicode clone") | Nicknames a mentor reads, class names | **Fixed.** Nicknames are NFKC-folded plain characters; look-alike names collide (`Sam`/`sam`/`5am`); zero-width and direction-changing characters are stripped from class names. Checked in the browser and again in the database. |
| bcrypt 72-byte truncation (the "52-character username" bug) | Mentor password check | **Fixed.** Passwords over 72 bytes are refused instead of silently cut. bcrypt only ever sees the password, never a username plus password, which was the original bug. |
| Timing attack on secrets | Mentor key, kid token, password | **Not exploitable.** Keys and tokens are 144 random bits, looked up by their SHA-256 hash, so response timing says nothing useful about the secret. The password goes through bcrypt. |
| Weak random tokens (`Math.random`) | Class codes, mentor keys, kid tokens | **Does not apply.** All are made in the database with `gen_random_bytes` (pgcrypto). `Math.random` in the Java sandbox is seeded on purpose, so lessons are repeatable, and is never used for anything secret. |
| Bypassing row level security | The four tables | **Not possible with the anon key.** RLS on, no policies, every privilege revoked; the only door is the eight functions, each of which checks a secret first. The Supabase security advisor was re-run after each change. |
| Prototype pollution | Loading a progress file, `localStorage` | **Not possible.** `normalise` copies only known fields and known lesson ids into new objects, so `__proto__` and `constructor` keys go nowhere (tests in `progress-mode.test.ts`). Files over 5 MB are refused, and only real timestamps are kept. |
| HTML or template injection (XSS) | Class names, nicknames, lesson Markdown | **Not possible.** Server text is always set with `textContent`; Markdown is escaped before formatting and links are limited to `https:`, `#` and relative paths; the CSP allows no inline script except hashed build scripts. |
| ReDoS (slow regular expressions) | Regexes run on a kid's code | **Checked.** No regex has nested repetition; 200,000-character hostile pastes run in milliseconds. The fuzz turned up a different crash (thousands of nested brackets, or a 50,000-term sum, overflowed the parser's stack). **Fixed**: those now get a message instead of a dead Run button. |
| JWT algorithm confusion | Tokens | **Does not apply.** Nebula issues and checks no JWTs. The anon key is checked by Supabase's own gateway. |
| SAML bypass, nOAuth email spoofing, 2FA code replay | Sign-in | **Do not apply.** There is no sign-in of any kind: no SSO, no OAuth, no email, no 2FA. |
| XXE (XML external entities) | XML parsing | **Does not apply.** Nothing parses XML. SVG art is static files, never parsed from user input. |
| Padding oracle | Encryption | **Does not apply.** Nebula decrypts nothing; Supabase traffic is TLS. |
| HTTP request smuggling, HTTP/2 Rapid Reset | Web servers | **Do not apply to our code.** Nebula runs no server; Vercel and Supabase (behind Cloudflare) terminate HTTP and are patched for both (Rapid Reset was CVE-2023-44487). |
| Web cache poisoning | Vercel's CDN | **Not exploitable.** Every response is a fixed file; nothing reflects a header or query into a page, and only content-hashed `/assets/*` are cached long. Supabase calls are POSTs with secrets and are not cached. |
| WebSocket hijacking | WebSockets | **Does not apply.** Nebula opens no WebSockets; the CSP's `connect-src` allows only this site and the Supabase HTTPS origin, which also blocks `wss:`. |

## What a mentor should still do

- Use a long mentor password (four random words or more). The throttle slows guessing; it does
  not make a short password safe. Change it with the SQL in CLASSES.md, "Setting it up".
- Keep the mentor key private: it opens the class report.
