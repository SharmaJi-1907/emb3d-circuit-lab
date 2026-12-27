# Contributing to Anu

Thank you for your interest in Anu. Bug reports, new parts, better explanations and code are all welcome, and you do not need to be an expert.

By taking part you agree to our [code of conduct](CODE_OF_CONDUCT.md). Your contribution is published under the [GPL-3.0-or-later](LICENSE) licence of the project.

## Ways to help

- **Report a bug** or **ask for a part** with the [issue forms](https://github.com/SharmaJi-1907/emb3d-circuit-lab/issues/new/choose).
- **Check Anu by hand** with the [checklist](docs/guides/CHECK_ANU.md), above all with a real board.
- **Good first contributions:** a missing part of a family that is already there (another logic chip or Zener diode), a pin or limit that is wrong, a clearer warning, or an item from [known issues](docs/KNOWN_ISSUES.md).
- **Something larger?** Please open an issue first, so that nobody works for nothing. The plans are in the [roadmap](docs/ROADMAP.md).

## Set up

You need Linux, [Node.js](https://nodejs.org) 22.12 or newer, and Git. The browser tests also need Google Chrome and the font Noto Sans (`sudo apt install fonts-noto-core` on Debian and Ubuntu), because they measure text.

```bash
git clone https://github.com/SharmaJi-1907/emb3d-circuit-lab.git anu
cd anu
npm install
npm run anu
```

| Command | What it does |
|---|---|
| `npm run anu` | Build and start the desktop app |
| `npm run anu:browser` | The window in a browser, quick to work on: http://localhost:3100/dev/ |
| `npm run lint` | ESLint, with no warnings allowed |
| `npm run typecheck` | The TypeScript compiler on all packages |
| `npm run test:unit` | Unit tests |
| `npm run test:window` | Tests of the window in a browser |
| `npm run test:desktop` | Tests of the real desktop app (not part of `npm test`) |
| `npm test` | Everything before a pull request |

How the packages fit together is in [ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Add a part

A part is data. The window needs no change for it.

1. **Describe it** in the fitting file in `packages/parts/src`, for example `diodes.ts` or `gates.ts`. The type is `PartDef` in `packages/contract/src/parts.ts`: name, pins, symbol, body, facts and sources. The quickest way is to copy a similar part. In a new file, also add its list to `index.ts`.
2. **Give every value a source.** Use the maker's data sheet and link to it. If a value is only an assumption of the simulator, say so. Never guess.
3. **Say how it behaves** in `packages/sim/src/devices.ts`, which says which part of the engine each of ours is. Many families, such as logic chips, only need a new entry.
4. **Check its 3D model.** `body.shape` names a model from `packages/ui/src/models`. Most packages exist already.
5. **Make its picture** with `node packages/ui/dev/make-pictures.mjs`.
6. **Test it.** Compare the simulator with the data sheet or a formula. General tests for all parts run by themselves with `npm run test:unit`.

## Add a board

1. Create a folder in `packages/boards/src` with an `index.ts` that exports `board` and `notes`. `d1-mini` is a good example. Boards with the same chip share its pins in `packages/boards/src/chips`.
2. Take sizes, pins and limits from the maker's documents, and name them as sources. Put anything you estimated into `notes`.
3. Add it to `FILES` in `packages/boards/src/index.ts`, in the order that users should see.
4. To use it in a circuit, add its part in `packages/parts/src/boards-wiring.ts`.
5. Run `npm run test:unit`. The tests check the pins, the outline and the sources.

## Make a change

1. Create a branch from `main`: `feat/…`, `fix/…` or `docs/…`.
2. Keep to one topic, and follow the [coding standards](docs/rules/CODING_STANDARDS.md).
3. Add a test that fails before your change and passes after it. See the [testing guide](docs/rules/TESTING_STRATEGY.md).
4. Update the documents that your change touches, and add a line to [CHANGELOG.md](CHANGELOG.md) for everything a user would notice.
5. Run `npm test`.

Commit messages are short and lowercase, with a type in front:

```
feat: add the 74hc4017 counter
fix: keep the wire on the pin after a turn
docs: explain the oscilloscope
```

## Open a pull request

- Choose `main` as the base and fill in the template.
- Add a screenshot when something looks different.
- All checks must be green. A maintainer reviews the change and may ask for improvements.
- Changes to `packages/contract`, to the project files or to flashing need extra care, because they affect all users.

Questions? Open an issue. We are glad to help.
