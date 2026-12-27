# 0010 — Anu is a free desktop app

- **Status:** Accepted

## Context

One application should cover the whole way: draw a circuit, see it work, write code, run it on a virtual board, and put it on a real one. It has to work offline and cost nothing. A web page cannot build firmware offline or help with drivers.

## Decision

- The product is **Anu**, a free, open-source, offline desktop app. Linux comes first, then Windows.
- There are no accounts, no server and no telemetry.
- The licence is **GPL-3.0-or-later**, so that every changed version stays free too.
- The older website stays as a working demo and gets no new features.

## Consequences

- Sharing a project means sharing a folder.
- There are no running costs, and no user data to protect on a server.
