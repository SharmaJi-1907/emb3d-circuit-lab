# Security rules

How Anu protects its users. How to report a problem is in [SECURITY.md](../../SECURITY.md).

## What we protect

| What | Threat | Protection |
|---|---|---|
| The user's computer | A project file, or a fault in the window, running code or reading files | The window is sandboxed, without Node and without the network. It gets a ticket for a folder, never a path. A strict content policy. Unused Electron features are switched off in the installer |
| The user's work | A crash, a full disk, another program changing the files | Safe saving, autosave in a separate place, a check for outside changes before every save |
| A project from a stranger | Building it runs tools on this computer | Anu asks whether you trust it before the first build. A yes is for this folder and this project ID. The window says which project it has; until then a project that was just opened counts as a stranger's. Python for a real board asks too: a board can pretend to be a keyboard. Files that change how the compiler is started (such as `build_opt.h`) are refused |
| Real boards | A wrong or interrupted flash | Flashing is never stopped or restarted automatically. Permanent chip settings are never written. A file is copied only to a drive that is a Pico waiting for one, and never through a link. What a board sends has a size limit |
| Downloads | A changed or broken file | Only https, only from addresses in our code, with a size limit, and the checksum is compared before the file is used |
| The project | Leaked keys | There is no server, and no keys are in the repository |

## Rules

1. Check everything that comes from a file, the clipboard or another process before using it, and limit its size.
2. A message to the main process is accepted only from our own page.
3. Nothing listens on a network port. There is **one exception:** Arduino's helper for serial ports can only connect over TCP. While a serial port is being opened, Anu listens on `127.0.0.1` (this computer only) for that one connection, and then stops listening. If anybody else connects as well, the port is closed and the user is told.
4. Whatever erases a board is asked by the main process, each time. The window alone cannot start it.
5. Never put text from a user or a file through `innerHTML`.
6. A new dependency needs a reason and a licence that fits GPL-3.0-or-later.
7. **Never commit a secret.** The repository is public. If a key leaks, replace it at once, then clean up.
