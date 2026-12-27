# 0001 — Folder structure of the website demo

- **Status:** Accepted
- **Applies to:** the website demo in `apps/website`

## Context

The code was in a few large files without a clear split, which made faults hard to find.

## Decision

- Source files are grouped by responsibility: `app/`, `views/`, `engines/`, `ui/`, `data/`, `services/`, `utils/` and `styles/`.
- Files that are copied unchanged are in `public/`.
- Documents are in `docs/`, and important decisions in `docs/decisions/`.

## Consequences

- Each screen and engine has one obvious place.
