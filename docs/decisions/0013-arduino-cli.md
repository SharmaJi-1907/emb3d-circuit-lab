# 0013 — arduino-cli for boards, libraries, building and uploading

- **Status:** Accepted (2026-12-26)
- **Date:** 2026-12-26

## Context

Anu has to build programs offline for Arduino and ESP32 boards, install board packs, use libraries from any folder, and show errors a beginner understands.

## Options considered

1. **PlatformIO.** More boards, but it needs Python, its build command has no error output that programs can read, and the terms of its online registry are unclear.
2. **arduino-cli.** ✅ Chosen. One 37 MB program without Python. In our test it built offline, reported errors as data, and used a library from an outside folder without copying it.

## Decision

- Anu starts arduino-cli as a separate program.
- Board tools are downloaded from their makers, as packs the user chooses. They are not inside the installer.
- Building and uploading are separate steps.

## Consequences

- Projects made for ESP-IDF or STM32Cube are not supported at first.
- arduino-cli installs the tools for every ESP32 chip at once. A one-chip pack needs our own trimmed index.
