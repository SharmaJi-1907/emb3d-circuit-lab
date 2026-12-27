# 0013 — arduino-cli builds and uploads code

- **Status:** Accepted

## Context

Anu has to build programs offline, install board packs, use libraries from any folder, and show errors that a beginner understands.

## Decision

- Anu starts arduino-cli as a separate program. It is one file, needs no other software, and reports errors as data.
- Board tools are downloaded from their makers, as packs that the user chooses. They are not part of the installer.
- Building and uploading are separate steps.
- Anu keeps its own folder for tools and never changes the user's Arduino folders.

## Consequences

- Projects made for ESP-IDF or STM32Cube are not supported at first.
