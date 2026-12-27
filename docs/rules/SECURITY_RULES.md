# Security rules

How Anu stays safe. The repo is **public**, so anything committed can be read by anyone. How to report a problem is in [SECURITY.md](../../SECURITY.md).

## Anu

| What | Threat | Protection |
|---|---|---|
| The user's computer | A project file, or a fault in the window, running code or reading files | The window is sandboxed, without Node and without the network. It gets a ticket for a folder, never a path. A strict content policy. Unused Electron features are switched off in the installer |
| The user's work | A crash, a full disk, another program changing the files | Safe saving, autosave in a separate place, a check for outside changes before every save |
| A project from a stranger | Building it runs tools on this computer | Anu asks whether you trust it before the first build. A yes is for this folder and this project ID. The window says which project it has; until then a project that was just opened counts as a stranger's. Python for a real board asks too: a board can pretend to be a keyboard. Files that change how the compiler is started (such as `build_opt.h`) are refused |
| Real boards | A wrong or interrupted flash | Flashing is never stopped or restarted automatically. Permanent chip settings are never written (step 4). A file is copied only to a drive that is a Pico waiting for one, and never through a link. What a board sends has a size limit |
| Downloads | A changed or broken file | Only https, only from addresses in our code, with a size limit, and the checksum is compared before the file is used |
| The owner | Leaked keys, surprise bills | No keys in the repo, no server, no service that asks for a card |

Rules:

1. Check everything that comes from a file, the clipboard or another process before using it, and limit its size.
2. A message to the main process is accepted only from our own page.
3. Nothing listens on a network port. **One exception, for the owner to review:** Arduino's helper for serial ports can only connect over TCP. While a serial port is being opened, Anu listens on `127.0.0.1` (this computer only) for that one connection, and then stops listening. If anybody else connects as well, the port is closed and the user is told.
4. Whatever erases a board is asked by the main process, each time. The window alone cannot start it.
5. Never put text from a user or a file through `innerHTML`.
6. A new dependency needs a reason and a licence that fits GPL-3.0-or-later.
7. **Never commit a secret.** If a key leaks, replace it at once, then clean up.

## The old website plan

_The rest of this page was written for the website with accounts and a server, which was dropped on 2026-12-26 ([ADR 0010](../decisions/0010-anu-desktop-app.md)). It is kept in case a server ever comes back._

### What we protect, and from what

| What | Threat | Protection |
|---|---|---|
| Users' private projects | Another user or a guest reading or changing them | **Row Level Security on every table** (`auth.uid() = owner_id`), with tests (Phase 3) |
| The admin panel and its data | A normal user reaching it | Role checked **by the database** and server functions, never by hiding a button; admin MFA; an audit log ([ADR 0006](../decisions/0006-admin-panel.md)) |
| API keys (AI, Supabase service key, Cloudflare, Sentry) | Leaked through the public repo or browser code | Keys only in server functions and secret settings (GitHub, Cloudflare, Doppler); only the Supabase **anon** key goes to the browser |
| The owner's money | AI abuse, SMS pumping, surprise bills | AI access by admin approval, per-user limits, a daily budget and kill switch ([ADR 0007](../decisions/0007-ai-assistant.md)); **no card on any free service** ([ADR 0004](../decisions/0004-backend-and-hosting.md)); phone login on hold |
| Visitors' browsers | Injected scripts (XSS) | Escape user text before `innerHTML`; messages use `textContent`; a CSP with no `unsafe-inline` once inline handlers are gone (Phase 0) |
| Saved circuits | Huge or malformed JSON, stored XSS | Validate against the circuit schema on save, cap the size (about 256 KB), allow only known part types |
| Accounts | Throwaway or fake sign-ups | Google or confirmed email only; disposable email domains refused at sign-up |
| Students' data | Privacy law | Store as little as possible (country only, never IP or exact place); privacy policy before launch; check COPPA/GDPR before classrooms |
| The database | Loss | A weekly backup (the free tier has none) and a tested restore |

### Rules

1. **Never commit a secret.** `.env` files are ignored. CI runs a secret scanner (gitleaks) from Phase 0. If a key leaks, **rotate it at once**, then clean up.
2. **Every table gets Row Level Security** before it holds real data, and a test proving one user can't read another's rows.
3. **Never trust the browser:** user ids, roles and limits are checked on the server or in the database.
4. **Admin actions** need the admin role, an MFA session, and write to `audit_log`.
5. **Server functions** check the login token, validate input, rate-limit, and return no internal errors to the browser.
6. **Security headers** on the host: CSP (`default-src 'self'`, `connect-src` limited to our Supabase URL), `frame-ancestors 'none'`, HSTS, `Referrer-Policy`, `X-Content-Type-Options`.
7. **Dependencies:** `npm audit --audit-level=high` in CI and Dependabot updates; a new dependency needs a reason in the PR, and a licence that fits MIT (no GPL code in the app).
8. **AI:** treat everything a user types as untrusted, and don't give the model any tool that writes data.
9. **Phone login** (if ever added): a CAPTCHA, one code per 60 s per number, an India-only allowlist and a daily cap.

### Before each phase merges

The security items in [REVIEW_CHECKLIST.md](REVIEW_CHECKLIST.md) ("Phase PR" and "Deploy") are checked, and new risks go in [RISK_REGISTER.md](../planning/RISK_REGISTER.md).
