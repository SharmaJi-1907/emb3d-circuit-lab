# 0002 — Page markup of the website demo

- **Status:** Accepted
- **Applies to:** the website demo in `apps/website`

## Context

Some screens are described in `index.html`, others are built by their script. Each screen needs one clear source.

## Decision

- **3D Viewer, Component Library and Dashboard** follow the markup that their `views/*.view.js` file and the stylesheets expect.
- **All other screens** follow `index.html`. Scripts and styles adapt to it.
- Titles, panels and buttons share one stylesheet.

## Consequences

- When an ID or a class changes, it changes in every place at once.
