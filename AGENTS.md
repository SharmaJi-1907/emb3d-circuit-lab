# Working on Anu

Rules for everybody who changes this repository, and for coding tools. People who are new here should start with [CONTRIBUTING.md](CONTRIBUTING.md).

## Project

Anu is a free, offline electronics lab for the desktop: circuit editor, live simulator, 3D breadboard, code editor and virtual boards. It is built with Electron, strict TypeScript, Canvas 2D and Three.js, without a UI framework. The structure is in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

```bash
npm run anu           # build and start the app
npm run lint          # ESLint, 0 warnings allowed
npm run typecheck     # all packages
npm run test:unit     # unit tests
npm run test:window   # the window in a browser
npm run test:desktop  # the real desktop app
npm test              # everything before a pull request
```

## Code

The details are in [CODING_STANDARDS.md](docs/rules/CODING_STANDARDS.md).

- A project changes only through commands in `packages/document`.
- Packages import each other by name, and only as ARCHITECTURE.md allows.
- Every pin, value and limit has a source. Never guess.
- Fix the cause, and keep the change small.
- `apps/website` is a finished demo: keep it working and add nothing.

## Tests

- A fix or feature has a test that fails before the change and passes after it.
- Never loosen a limit to make a test pass. Report failures honestly.
- More in [TESTING_STRATEGY.md](docs/rules/TESTING_STRATEGY.md).

## Security

- No secrets in the repository. The window stays sandboxed.
- Check everything that comes from a file or another process.
- Never upload to a real board or erase one without the user's clear yes.
- More in [SECURITY_RULES.md](docs/rules/SECURITY_RULES.md).

## Documents

Update them in the same pull request:

| When | Update |
|---|---|
| A user would notice the change | [CHANGELOG.md](CHANGELOG.md), and [USING_ANU.md](docs/guides/USING_ANU.md) if it changes how something is used |
| A bug is found but not fixed | [KNOWN_ISSUES.md](docs/KNOWN_ISSUES.md) or an issue |
| The structure changes | [ARCHITECTURE.md](docs/ARCHITECTURE.md) |
| An important decision is made | A new file in [docs/decisions/](docs/decisions/) |

- Write short, plain English.
- Public files describe Anu itself: they do not name or compare other products. Credits and sources that a licence or a value needs stay.

## Git

- Work on a branch from `main`, never on `main` itself. One logical change per commit.
- Messages are `type: short description`, lowercase, under 72 characters, without tool attribution.
