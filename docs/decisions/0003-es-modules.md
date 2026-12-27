# 0003 — ES modules in the website demo

- **Status:** Accepted
- **Applies to:** the website demo in `apps/website`

## Context

Files used to share code through global names. A missing file was only noticed when the page failed.

## Decision

- Files use `import` and `export`, so a missing file stops the build.
- Four names stay on `window` as the public interface for inline handlers and tests: `CircuitApp`, `CircuitLabData`, `ThreeViewer` and `CircuitSimulator`. Each is set in exactly one place.

## Consequences

- `apps/website/src/main.js` imports the entry file of each part in the order they depend on each other.
