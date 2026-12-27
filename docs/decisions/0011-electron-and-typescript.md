# 0011 — Electron and strict TypeScript, with our own navigation

- **Status:** Accepted (2026-12-26)
- **Date:** 2026-12-26
- **Replaces:** [ADR 0009](0009-vanilla-js-with-type-checks.md) for Anu. The website in `src/` stays plain JavaScript

## Context

Anu needs a window that looks the same on every computer, draws 2D and 3D quickly, and installs without extra steps. The simulation engines that passed our tests are written in TypeScript.

## Options considered

1. **Tauri.** A tiny download, but on Linux it uses the system's web component, which differs between computers and can fall back to slow 3D drawing. In published tests it did not save memory.
2. **Qt or native Rust.** Every engine would have to be rewritten.
3. **Electron.** ✅ Chosen. About 100 MB to download in our trial, and nothing else to install.

## Decision

- Electron, with strict TypeScript and no UI framework. Navigation and screens are our own.
- The window is sandboxed. The simulator runs in its own process, so a crash or an endless loop cannot freeze the window or lose work.
- All parts talk through the types in `packages/contract`.
- TypeScript is limited to syntax that can simply be erased, so any tool can run it.
- Node 22.12 or newer is needed for development.

## Consequences

- The app uses more memory than a native one. The limit is 600 MB when idle.
- Electron must be updated regularly for security fixes.
- The window can be replaced later without touching the simulator, the document or the parts.
