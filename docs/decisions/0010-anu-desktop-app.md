# 0010 — The product is Anu, a free desktop app; the website is only a demo

- **Status:** Accepted (2026-12-26)
- **Date:** 2026-12-26
- **Replaces:** [ADR 0004](0004-backend-and-hosting.md) and [ADR 0006](0006-admin-panel.md)

## Context

The plan was to turn the website into a public product with accounts, a server and an admin panel. The owner now wants one application that covers the whole path: draw a circuit, see it work, write code, run it on a virtual board and put it on a real one. It has to work offline and cost nothing.

## Options considered

1. **Continue the website.** It needs a server, accounts and hosting limits. A browser page cannot build firmware offline or help with drivers.
2. **A desktop app.** ✅ Chosen. No server, no accounts, no monthly cost, and it can use the computer's tools and USB ports.

## Decision

- The product is **Anu**, a free, open-source, offline desktop app. The plan is [ANU_PLAN.md](../planning/ANU_PLAN.md).
- **Linux first.** Windows comes after the Linux version works.
- It is built in this repository, in `apps/` and `packages/`. The website in `src/` stays as a working demo and gets no new features. Its 3D models are not reused.
- There are no accounts, no server, no admin panel and no telemetry.
- The licence is **GPL-3.0-or-later**, so that every changed version stays free too. It also lets us use GPL tools. The website's plan said MIT, but no licence file was ever added.

## Consequences

- Supabase, Cloudflare, login and the admin panel are dropped, with their risks and costs.
- ADR 0008 (phase branches) stays.
- Sharing a project means sharing a folder.
