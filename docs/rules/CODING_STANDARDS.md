# Coding standards

The rules that every change follows.

## Anu (`apps/desktop`, `packages`)

- Strict TypeScript, checked by `npm run typecheck`. Only syntax that can be erased: no enums, no parameter properties.
- **A project changes only through a command** in `packages/document`, so undo always works.
- **`packages/contract` is shared by everything.** Changes to it, and to the [project files](../decisions/0014-project-format.md), need a careful review.
- Import another package only by its name (`@anu/document`), never by a path into its folder. [ARCHITECTURE.md](../ARCHITECTURE.md) says who may import whom.
- Parts and boards are data. A new part needs no change in the window.
- Every value has a source. When there is none, say "model-only". Never guess.
- Only `packages/sim` uses the vendored engine. Every change to vendored files is listed in its [README](../../packages/sim/vendor/bredbord/README.md).
- Warnings say in plain words what is wrong and what to do.
- Calculations and logic are kept apart from the page, so they can be tested without a browser.

## Everywhere

- 2 spaces, UTF-8 and LF line endings (`.editorconfig`). File names are `kebab-case`.
- Comments are short, in simple English, and say **why**.
- Match the code around you.
- Lint stays at **0 warnings**.
- Colours come from design tokens, never from fixed values in code.
- Text from a user or a file never goes through `innerHTML`. See [SECURITY_RULES.md](SECURITY_RULES.md).
- Nothing unused: no dead styles, no buttons without a function, no exports that nobody imports.
- A refactor changes no behaviour, and a comparison before and after proves it.
- Do not edit generated files (`dist/`).

## The website demo (`apps/website`)

It is kept working and gets no new features. It is plain JavaScript with ES modules ([ADR 0003](../decisions/0003-es-modules.md)), and its page markup follows [ADR 0002](../decisions/0002-screen-markup.md).
