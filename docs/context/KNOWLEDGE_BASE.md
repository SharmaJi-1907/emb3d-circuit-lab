# Knowledge base

Facts and research the plan rests on, **with sources**, so nobody has to research them again. Numbers change: each section has the date it was checked. Re-check before relying on it for a launch. Anything marked _unverified_ could not be confirmed from an official source.

## Anu's research (checked 2026-12-26)

The full reports are kept by the owner outside this repository. What the plan rests on:

- **Nearest rivals:** netfault (MIT), ElectriCAD (GPL-3.0, Windows only) and WireWise (a prototype) each do a part of what Anu plans. We found none that is free, offline and beginner-ready on both systems, runs your compiled program in the circuit, and compares it with a real board by fixed rules.
- **What breaks uploads:** in 53 solved upload problems we read, wiring and faulty boards caused 20, drivers and permissions 9.
- **Sizes for ESP32 (core 4.0.0, Linux):** all tools 2,200 MB; one classic ESP32 527 MB; one S3 563 MB; one C3 1,040 MB. Debug tools add about 45 to 48 MB.
- **Virtual chips:** Uno and Nano run in the engine we use. Espressif's emulator runs in a browser but is closed source. esp32sim is MIT. No virtual ESP8266 was found.
- **The 555:** TI's LM555 sheet gives 80 mV at 4.5 mA for the discharge pin (typical) and 2.25 % timing error. The simple textbook formula ignores that voltage, so at 5 V with small resistors it is 2 to 3 % away from the real chip.
- **IRF9540** (Vishay sheet 91078): threshold 2 to 4 V, at most 0.20 ohm at 10 V.
- **Drivers cannot be packed:** FTDI's licence forbids it, and no permission was found from the others.

## Formulas and tables behind the Ask screen (2026-12-27)

Each answer shows its own source. They are in [packages/search/src/sums.ts](../../packages/search/src/sums.ts):

- **555:** [Texas Instruments LM555 datasheet, SNAS548](https://www.ti.com/lit/ds/symlink/lm555.pdf).
- **Colours and letters on resistors (4k7):** IEC 60062.
- **The E12 values** (10, 12, 15, 18, 22, 27, 33, 39, 47, 56, 68, 82): IEC 60063.
- **arduino-cli:** `lib search` downloads its list again when the stored one is more than an hour old. Without the internet it fails, although the list is there.

## Debugging Arduino programs (2026-12-27)

Found by building with arduino:avr 1.8.8 (avr-gcc 7.3) and reading what the compiler wrote:

- The pack builds with `-flto`, which moves code between functions. For debugging, `-fno-lto` is needed, through `compiler.cpp.extra_flags` and its sisters.
- With `-Os` or `-Og` lines share code and variables lose their place. `#pragma GCC optimize ("O0")` at the top of the user's own files gives each line its own code, while the core and the libraries stay fast.
- `-fno-var-tracking` makes the compiler name a variable's place in memory rather than guess at registers.
- The compiler counts data memory from `0x800000`.
- Interrupt handlers put the chip's status away with `push r0`, and the compiler's notes on the stack leave that byte out. Everything put away later lies one byte further than the notes say.

## Three.js in Anu (2026-12-27)

- Three.js 0.186 warns about `PCFSoftShadowMap`. Use the default shadows with `shadow.radius`.
- `gl.finish()` does not wait in Chrome, so times measured round a draw call hide the real cost. Measure from picture to picture.
- Mirroring a room in metal (PMREM) costs about 6 s without a graphics card.
- Chrome without a graphics card prints "GPU stall due to ReadPixels" for every 3D canvas, also an empty one. The window tests let exactly this line through on the 3D Boards screen.

## The first three boards (checked 2026-12-27)

The data goes into `packages/boards`, with every source. No real board was measured.

- **Uno R3 and Nano:** pin positions and outlines come from Arduino's own board files and agree with KiCad's footprints. Pin order, chip pins and functions agree with [Arduino's pinout sheet of the Uno](https://docs.arduino.cc/resources/pinouts/A000066-full-pinout.pdf), [that of the Nano](https://docs.arduino.cc/resources/pinouts/A000005-full-pinout.pdf) and Microchip's datasheet. 20 mA from a pin, 50 mA from the 3.3 V pin.
- **ESP32 DevKit V1 (30 pins, ESP32-WROOM-32):** pin order from DOIT's schematic and three more sources; functions checked against Espressif's datasheet. Copies differ: about 0.5 mm in size, up to 1.4 mm in the holes, and the lights sit in different places. A 36-pin board with the same name exists and is another board.
- **Estimated, not confirmed:** almost all heights of parts, the thickness of the Uno and the ESP32 board, USB socket sizes on the Nano and the ESP32, and the ESP32's lights. These only change how the 3D model looks, not the pins.
- **No maker's figure found:** the highest voltage for VIN on the ESP32 board. 5 V is safe, because VIN is the USB's 5 V behind a diode.
- **Where sources disagree:**
  - Wokwi has the ESP32's VN above VP. Four other sources have EN, VP, VN, and we follow them.
  - Arduino's text says the Nano has Micro-B USB. Its board file and tech specs say Mini-B, which we use.
  - The Uno's datasheet table prints "A4/SD4" where the board says SDA.
  - KiCad's Uno footprint is mirrored.

## Languages and flashing, board by board (checked 2026-12-27)

What arduino-cli can build, and how big each pack is to download:

| Boards | Pack | Download | Needs |
|---|---|---|---|
| Uno, Nano, Mega, Leonardo, Micro, Pro Mini | `arduino:avr` | 49 MB | — |
| Raspberry Pi Pico | `arduino:mbed_rp2040` | 113 MB | — |
| ESP8266 (NodeMCU, D1 mini) | `esp8266:esp8266` | 114 MB | `python3` on Linux |
| STM32 (Blue Pill, Black Pill, Nucleo) | `STMicroelectronics:stm32` | about 370 MB | An ST-Link for the Blue Pill; the Black Pill can also use USB (DFU) |
| ESP32, S3, C3 | `esp32:esp32` | about 1.8 GB | `python3` on Linux. A pack for one chip is much smaller, see [EXPERIMENTS.md](../tracking/EXPERIMENTS.md) |

- **C and assembly** (`.c`, `.S`) are built by the same tools, beside a `.ino` file.
- **MicroPython 1.29** exists for the ESP32, S3, C3, ESP8266, Pico, Pico 2 and the STM32F401 and F411 ([downloads](https://micropython.org/download/)). There is none for AVR boards or the Blue Pill: their memory is too small. Programs are sent over the serial port ("raw REPL", [described here](https://docs.micropython.org/en/latest/reference/repl.html)), so no other tool is needed.
- **Flashing an ESP** without Python: [esptool-js](https://github.com/espressif/esptool-js) (Apache-2.0). **Flashing a Pico:** copy a UF2 file to the drive it shows when its button is held.
- **Rust** needs its own compiler: about 127 MB, plus 13 to 14 MB for each kind of chip (Pico, STM32, ESP32-C3). The ESP32 and S3 need a changed compiler (about 367 MB, [espup](https://github.com/esp-rs/espup)). AVR needs a fixed "nightly" version. Support for the ESP8266 has ended.
- Sizes were read from the pack lists and download pages. Of these packs, only `arduino:avr` and the trimmed ESP32 pack were installed and tried here.

## Virtual chips and 3D breadboards others have made (checked 2026-12-27)

- **Bredbord** (MIT), whose engine Anu already uses, also has a 3D breadboard, about 25 sensors, displays and motors, and a virtual Pico and ESP32. Anu took over the modules and boards, with the changes listed in its [README](../../packages/sim/vendor/bredbord/README.md).
- **Pico:** [rp2040-wasm](https://www.npmjs.com/package/rp2040-wasm) (MIT), and [rp2040js](https://github.com/wokwi/rp2040js) (MIT). The chip's boot ROM is a separate file: BSD-3-Clause, except its floating-point part, which its author gives under GPL version 2.
- **STM32:** no free virtual chip that we have tested. Renode is still the plan.
- **The site the owner heard of ("Okra")** was not found. The closest are OhmYard (GPL-3.0, a 3D workbench) and Tinkered (tinkered.ai, a 3D breadboard, not open source).

## How online simulators work (checked 2026-09-18)

- **Wokwi** ([docs](https://docs.wokwi.com/)):
  - Microcontrollers are emulated **in the browser**. User code is compiled on Wokwi's servers with the official Arduino tools.
  - MIT libraries: `avr8js` (the AVR CPU only; you write the peripherals), `rp2040js` (Raspberry Pi Pico, UF2/HEX, MicroPython) and `wokwi-elements` (parts drawn as Lit + SVG web components, display only).
  - The ESP32/STM32 emulators are **not** open source.
  - Analog support is very basic: [resistor dividers are an open request](https://github.com/wokwi/wokwi-features/issues/203), and there is no SPICE.
  - Save format: [`diagram.json`](https://docs.wokwi.com/diagram-format), with `parts[]` (id, type, position, rotation, attributes) and `connections[]` (`["part:pin","part:pin",colour,route]`).
  - Custom chips are written in C/Rust compiled to WebAssembly.
  - Pricing: [free public projects; paid plans for private projects and builds](https://wokwi.com/pricing).
- **Tinkercad Circuits** (Autodesk):
  - Runs in the browser: analog + digital, the Arduino Uno and micro:bit, and a blocks or text editor.
  - [Classrooms with class codes, no student email needed](https://www.tinkercad.com/teachers).
  - Its engine, and where Arduino code runs, are _unverified_.
- **Falstad CircuitJS1** ([docs](https://www.falstad.com/circuit/doc/)):
  - Runs fully in the browser, using modified nodal analysis with time steps, companion models for capacitors and inductors, and repeated iteration for nonlinear parts.
  - **GPL-2.0**, so embed it by iframe only and never copy its code.
- **CircuitLab.com**: its own SPICE-like engine in the browser ([FAQ](https://www.circuitlab.com/docs/faq/)).
- **EveryCircuit** ([help](https://everycircuit.com/help)): its own engine, with moving current dots and values you can change while it runs.
- **EasyEDA Pro** ([docs](https://prodocs.easyeda.com/en/simulation/introduction/)): SimulIDE for real time, plus ngspice.
- **SimulIDE** is GPL-3.
- **Proteus VSM** ([site](https://www.labcenter.com/simulation/)): SPICE plus microcontroller co-simulation (desktop, commercial).
- **ngspice in the browser:**
  - ngspice itself is BSD, with LGPL/MPL/GPL exceptions in some files ([COPYING](https://github.com/ngspice/ngspice/blob/master/COPYING)).
  - [`eecircuit-engine`](https://github.com/eelab-dev/EEcircuit-engine) (MIT) runs a netlist and returns the results, in batch style. Its size and speed are _unverified_.
- **Nobody found does live co-editing.** Multi-user means accounts, public/unlisted/private projects, share links, fork and classrooms.
- **What we take from this:**
  - simulation in a Web Worker
  - one saved format like `diagram.json`
  - the drawing kept apart from the maths
  - a breadboard as one part with connected rows
  - probes as parts
  - EveryCircuit-style live overlays

  All of this is in [ADR 0005](../decisions/0005-simulator-engine.md).

## Backend, login and hosting (checked 2026-09-18)

- **Supabase Free:** 50K monthly active users, 500 MB database, 1 GB storage, 5 GB egress, 500K Edge Function calls, 2 projects. **Paused after 1 week idle, no backups** ([pricing](https://supabase.com/pricing)). There is a Mumbai region `ap-south-1` ([regions](https://supabase.com/docs/guides/platform/regions)). Realtime Presence is free up to 200 connections at once ([billing](https://supabase.com/docs/guides/platform/billing-on-supabase)). Whether it restricts or charges at the quota is _unverified_.
- **Firebase:** Auth is 50K MAU. Server functions and phone login need the Blaze plan (card) ([pricing](https://firebase.google.com/pricing)).
- **Appwrite Cloud:** 75K MAU; also pauses when idle ([pricing](https://appwrite.io/pricing)).
- **PocketBase** is pre-1.0 ([docs](https://pocketbase.io/docs/)).
- **Clerk:** no MFA on free ([pricing](https://clerk.com/pricing)).
- **Auth libraries:** Lucia was deprecated in 2025 ([notice](https://github.com/lucia-auth/lucia/discussions/1707)). Better Auth is the usual pick for a custom Node backend.
- **Cloudflare:** static assets are free and unlimited, and Workers get 100K requests/day on Free. Over that, requests **fail and are not charged** ([limits](https://developers.cloudflare.com/workers/static-assets/billing-and-limitations/)). Only an account with a paid product is metered. That separate accounts are allowed is _unverified_ in the terms.
- **Sentry Developer (free):** 5K errors/month ([pricing](https://sentry.io/pricing/)).
- **Common Supabase mistake:** forgetting Row Level Security ([article](https://dev.to/victor_yrazusta/10-common-supabase-security-misconfigurations-and-how-to-fix-them-do8)).

## GitHub Student Developer Pack (checked 2026-09-18, [pack page](https://education.github.com/pack))

**In the pack:**

| Offer | What you get |
|---|---|
| [Azure for Students](https://azure.microsoft.com/en-us/free/students) | $100 / 12 months, no card; disabled (not billed) when it runs out |
| [Heroku](https://www.heroku.com/github-students/) | $13/month for 24 months, **card required**, then billed |
| Appwrite Education | Pro-level limits while a student |
| MongoDB Atlas | $50 credit |
| Clerk | Pro while a student |
| Sentry | Team, 1 year |
| Datadog | Pro, 2 years |
| New Relic, Doppler | While a student |
| Domains (Namecheap .me, .TECH, Name.com) | Free for year 1, then full-price renewal |

**Not in the pack:** DigitalOcean left it ([report](https://aistudentdiscount.com/digitalocean-github-student-developer-pack-credits/)), and Twilio was removed in 2023 ([discussion](https://github.com/orgs/community/discussions/59485)). Supabase, Firebase, Vercel, Netlify, Render and Railway were never in it.

## Phone (OTP) login in India (checked 2026-09-18)

- **TRAI DLT registration** is needed to send SMS to Indian numbers. It costs about ₹5,900/year and usually needs PAN, GST or business papers ([guide](https://www.smscountry.com/blog/jio-dlt-registration-guide/)).
- **MSG91** costs about ₹0.15–0.20 per OTP, plus GST ([pricing](https://msg91.com/in/pricing/otp)).
- **Supabase phone login** needs your own SMS provider, or the [Send SMS hook](https://supabase.com/docs/guides/auth/auth-hooks/send-sms-hook) ([phone login](https://supabase.com/docs/guides/auth/phone-login)).
- **Firebase phone login** needs the Blaze plan. Its India SMS price and whether it handles DLT are _unverified_.
- **WhatsApp authentication messages** cost about ₹0.115 each, with no DLT, but need a Meta Business account ([pricing summary](https://www.authgear.com/post/whatsapp-api-pricing/)).
- **Risk:** SMS pumping (bots requesting OTPs). Defend with a CAPTCHA, rate limits, a country allowlist and a daily cap.

## The owner's `pcb-board-3d-model` skill (read 2026-09-18)

- **Where:** `~/Downloads/files (8)/pcb-board-3d-model.skill`, a zip containing `SKILL.md`, `scripts/pcb3d.py` and examples for the ESP32 DevKit V1, micro:bit v2 and Pico 2 W.
- **Pipeline:** research → notes → JSON spec → `build_model.py` → GLB (metres, Y-up, PBR, embedded textures) → renders to check → web pages.
- **It already built an Arduino Uno:** `~/Downloads/files (8)/rgbduino_uno.glb` (**4 MB**, 34 meshes) with its spec `rgbduino_uno.json`.
- **Important:** the exporter merges geometry **by material** (all gold in one mesh, all plastic in another…), so **pins are not separate objects**. For clickable pins in CircuitLab, either read pin positions from the spec's `headers` (position, pitch, count, labels) and add invisible click targets, or add an option that exports `pin_<n>` nodes.
- The skill also saves the board's top artwork as a PNG, which the Board Explorer can use as a real board picture.
- The models need compressing for the web (for example `gltf-transform` with meshopt + WebP), aiming for under 1 MB each.

## Self-hosting an AI model (not yet researched in depth)

- These points are general knowledge, _unverified_ for our load. Research before Phase 8, and record the results in [EXPERIMENTS.md](../tracking/EXPERIMENTS.md):
  - Small open models (1–4B parameters, quantized) run on CPU with `llama.cpp` or Ollama, at a few words per second.
  - Oracle Cloud Always Free ARM VMs (up to 4 cores, 24 GB) are often out of capacity, and sign-up asks for a card.
  - LoRA fine-tuning fits on free notebook GPUs (Kaggle, Colab), with limited hours.
  - Model licences differ, so check each one for public use.
