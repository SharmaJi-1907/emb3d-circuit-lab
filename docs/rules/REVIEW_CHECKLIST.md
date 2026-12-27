# Review checklist

For everybody who opens or reviews a pull request.

## Every pull request

- [ ] It does one thing, and its description says what and why
- [ ] `npm test` passes
- [ ] A test fails before the change and passes after it
- [ ] New or changed browser tests pass four times in a row (`--repeat-each=4`)
- [ ] There are no red errors in the console on the screens it touches
- [ ] The code follows the [coding standards](CODING_STANDARDS.md)
- [ ] No secrets, build output or `node_modules` are included
- [ ] A new dependency has a reason and a licence that fits GPL-3.0-or-later
- [ ] The documents and [CHANGELOG.md](../../CHANGELOG.md) are up to date

## A new part or board

- [ ] Every pin, limit and size has a source from the maker
- [ ] The simulator was compared with the data sheet or a formula
- [ ] The 3D model has the right pins in the right order

## Extra care

- [ ] A change of the contract or the project files: old projects still open
- [ ] A change of flashing or serial ports: it was tried with a real board, or the pull request says that it was not
- [ ] A change of the rules for trusting a project: see [SECURITY_RULES.md](SECURITY_RULES.md)

## Before a release

- [ ] Lint, types, unit, window and desktop tests pass
- [ ] The installers build, and the app starts from them
- [ ] The [checklist for checking by hand](../guides/CHECK_ANU.md) was done
- [ ] [KNOWN_ISSUES.md](../KNOWN_ISSUES.md) is up to date, and the changelog has a heading for the version
