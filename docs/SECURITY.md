# Security review

What Nebula is, for an attacker: a static site (HTML, CSS, JavaScript and art) on Vercel, with
no server code of its own, no accounts, no cookies and no logins. Kids' progress is in their own
browser. Nothing is sent anywhere. Headers are in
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
| HTTP request smuggling, HTTP/2 Rapid Reset | Web servers | **Do not apply to our code.** Nebula runs no server; Vercel and GitHub answer the requests. |
| Web cache poisoning | Vercel's CDN | **Not exploitable.** Every response is a fixed file; nothing reflects a header or query into a page, and only content-hashed `/assets/*` are cached long. |
| WebSocket hijacking | WebSockets | **Does not apply.** Nebula opens no WebSockets; the CSP's `connect-src` allows only this site. |

