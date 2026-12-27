# 0011 — Electron and strict TypeScript

- **Status:** Accepted

## Context

Anu needs a window that looks the same on every computer, draws 2D and 3D quickly, and installs without extra steps.

## Decision

- Electron, with strict TypeScript and no UI framework. Navigation and screens are our own.
- The window is sandboxed. The simulator runs in its own process, so a crash or an endless loop cannot freeze the window or lose work.
- All parts talk through the types in `packages/contract`.
- TypeScript is limited to syntax that can simply be erased, so any tool can run it.

## Consequences

- The app uses more memory than a native one. The limit is 600 MB when idle.
- Electron must be updated regularly for security fixes.
- The window can be replaced without touching the simulator, the document or the parts.
