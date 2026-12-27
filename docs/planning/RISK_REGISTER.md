# Risk register

What could go wrong with [Anu](ANU_PLAN.md), how likely it is, and what we do about it. Review it at the end of every phase ([REVIEW_CHECKLIST.md](../rules/REVIEW_CHECKLIST.md)). Add a row when a new risk appears.

Likelihood / impact: **H** high · **M** medium · **L** low

| # | Risk | Likelihood | Impact | What we do | Step | Status |
|---|---|---|---|---|---|---|
| R17 | **A simulated value looks right but is wrong** | M | H | Tests against ngspice and formulas; a trust label on every part; a source for every value | 1+ | Open |
| R18 | **The simulation engine is only weeks old**, and some circuits do not settle | H | M | Our own copy and tests, our own interface, a time limit on every call, a plain message when it cannot keep up | 0+ | Open |
| R19 | **Lost work**: a crash, a power cut, or another program changing the files | M | H | Safe saving, autosave in its own place, a check for outside changes before every save, the simulator in its own process | 0+ | Mitigated, tested |
| R20 | **The file format has to change** after people have projects | H | H | Version numbers from the first day, unknown data kept, one sample project of each release opened in the tests forever | 0+ | Open |
| R21 | **Too much for one developer** | H | H | One step at a time, each one released. AI agents build in separate folders behind one contract | All | Open |
| R22 | **The virtual ESP32 may not be shippable**: Espressif's emulator is closed source | M | M | esp32sim (MIT) is built in now and runs MicroPython. Arduino C++ programs are still open | 2 | Mitigated |
| R26 | **ESP32 programs that never call `delay()` run 5 to 12 times too slowly** on the virtual chip | H | M | Show the real speed on screen and suggest `delay(1)`. Try esp32sim, which has a faster method | 2 | Open |
| R23 | **Size**: compilers are far bigger than Anu | H | M | Packs for one chip, downloaded only when wanted, sizes shown first | 3 | Open |
| R24 | **Security holes in Electron** | M | M | Sandboxed window, no network ports, locked-down build options, regular updates | 0+ | Open |
| R25 | **A project from a stranger runs harmful code** when it is built | L | H | Anu asks whether you trust it before the first build | 3 | Mitigated, tested |
| R27 | **Uploading, the serial port and the connection doctor have never met a real board.** They pass their tests with recorded and made-up answers only | H | M | Say so in the release notes; try an Uno or Nano and an ESP32 before 0.4; ports are only opened when the user asks | 4 | Open |
| R28 | **arduino-cli or Arduino's download addresses change** | L | M | One fixed version with its checksum in our code; what is installed keeps working offline; a newer version is tried before it is used | 3 | Open |
| R29 | **People copy a wrong pin or limit onto a real circuit** and destroy a part. There are 142 parts and 23 boards now | M | H | Every fact has a source; an independent tester compared the chips, transistors and regulators with their makers' drawings; ready-made modules say "read the letters on yours" | 1–2 | Open |
| R30 | **A licence does not fit.** The Pico's boot ROM has a small part under GPL version 2, and two packages of the ESP flasher have licences that were not on our list | L | H | Kept as separate files with their licence texts; the build stops at any licence nobody looked at; the owner decides before a release | 2, 4 | Open |
| R31 | **Writing MicroPython to a board erases it**, and was only tried with a stand-in | M | M | Anu says that nobody has tried it yet; try each kind of board before a release | 4 | Open |

**The risks below belong to the old website plan.** R5, R13 and R16 still apply to Anu; the others closed with it on 2026-12-26.

| # | Risk | Likelihood | Impact | What we do | Phase | Status |
|---|---|---|---|---|---|---|
| R1 | Supabase Free **pauses** the project after 1 week with no use, so the live site's login and saves stop working | M | H | A weekly GitHub Action backs it up (and keeps it active; whether that is allowed is unverified); real use during classes; move to Pro (about $25/month) when there are regular users | 3 | Closed |
| R2 | **No backups** on Supabase Free: a bad migration or deleted data is lost for good | M | H | A weekly `pg_dump` to private storage; one restore test before the beta; migrations reviewed in the PR | 3 | Closed |
| R3 | **Free-tier limits or prices change** | M | M | Limits written down with dates ([KNOWLEDGE_BASE.md](../context/KNOWLEDGE_BASE.md)), re-checked before launch; the admin panel warns at 80% | 3–4 | Closed |
| R4 | **A surprise bill** (a card on a service, an AI key abused, SMS pumping) | M | H | No card on any free service; AI by admin approval with a budget and kill switch; phone login on hold | All | Closed |
| R5 | **A secret leaks** through the public repo | M | H | Secrets only in secret settings or Doppler; gitleaks in CI; rotate at once if leaked | 0+ | Open |
| R6 | **Row Level Security gaps**: a user reads another's data | M | H | RLS on every table before real data, with tests for each policy; review in every phase PR | 3+ | Closed |
| R7 | **The simulator engine is harder than planned** (convergence, speed, accuracy) | H | H | Build it in small steps with unit tests against ngspice; the old engine stays until the new one passes; accuracy trials in [EXPERIMENTS.md](../tracking/EXPERIMENTS.md); 5–7 weeks allowed | 1 | Closed |
| R8 | **GPL code gets copied in** by mistake (Falstad, SimulIDE, QEMU, simavr), which conflicts with MIT | L | H | Rule in [CODING_STANDARDS.md](../rules/CODING_STANDARDS.md); a licence check for each new dependency in the PR | 1, 5 | Closed |
| R9 | **The Arduino build service** is abused (heavy or harmful code) or costs money | M | M | Sandboxed container, time and size limits, rate limits, logged-in users only; decide the host before Phase 5 | 5 | Closed |
| R10 | **Hosting our own AI model** isn't free or is too slow on CPU | H | M | The AI function keeps the model behind a switch; measure speed in EXPERIMENTS; the owner decides whether to keep the server on | 8 | Closed |
| R11 | **3D models are too big** for students on slow mobile data | M | M | Compression to under 1 MB, load only when opened, a size check in tests | 2 | Closed |
| R12 | **Children's data rules** (COPPA, GDPR, India's DPDP Act) when schools use it | M | H | Store as little as possible; privacy policy before the beta; check the rules before classrooms (Phase 6) | 3, 6 | Closed |
| R13 | **One developer**: illness, exams or other work stop progress, and context gets lost | H | M | The handoff system (PROJECT_CONTEXT, SESSION_LOG, RESUME_PROMPT); small phases that each ship something; a stable, verified `main` | All | Mitigated by docs |
| R14 | **Separate Cloudflare accounts** may not be allowed by its terms | L | M | Check the terms before Phase 0; the backup is GitHub Pages (static only) | 0 | Closed |
| R15 | **Student Pack offers end** when the owner stops being a student (Sentry Team, Doppler) | M | L | Only nice-to-haves depend on them; the free plans cover the basics | 0+ | Closed |
| R16 | **The board pin data is wrong** (for example the Uno list, D50, written from the standard layout) | M | M | Check each board against the maker's official pinout; the skill's research notes cite sources | 2 | Open |
