# Observations

Lessons learned while building CircuitLab: what went wrong, what worked, and what to do differently. Add one when something surprises you ([AGENTS.md](../../AGENTS.md)). Newest first.

## 2026-12-27

- **A picture can lie as well as a test.** The first picture of the 3D breadboard looked right, and its wires were made up. The builder said so when asked how it worked. Ask "what is this made from?" before telling anyone that it works.
- **"Same wiring" is not "can be built".** The breadboard joined the right pins from the start, but some wires went under a big board, where no hand can plug them in. Only a tester who thought about real hands found it.
- **Write the checker twice.** The second tester wrote a wiring checker without reading the first one, and proved it with 471 wiring faults made on purpose. That is why "no wrong wiring" can be believed.
- **Do not run tests while others edit.** Five circuit tests failed with wrong values because the tests themselves were half written. It cost an hour to prove that the simulator was right.
- **One Run.** Every part of "Run" worked, and a beginner would still have thought Anu was broken: the green button did not start the program. Nobody saw it until somebody used the examples like a user.
- **Look at the real app on a real screen.** The test browser hides scrollbars, so nobody saw that "Potentiometer" lost its last letter in the desktop app. One picture of the packaged app showed it at once (D138).
- **Random tests must be awaited.** Since fast-check 5, `fc.assert` answers later. Without `await` the test is marked as passed and the failure appears elsewhere (E39).

- **A compiled file remembers where it was made.** A small test program held the owner's home folder in its debug data, and this repository is public. Search the files to be committed for `/home/` first, the binary ones too (`grep -a`).
- **Look at the screenshot, not only at the test.** The debugger's window test checked that the LED was lit and passed. The picture showed 0 A beside 100% brightness (D114).
- **The referee can be wrong too.** A stored ngspice value was 1.8% off for a day, and the test still passed because its limit was 3%. Check a reference at half its time step before storing it, and look twice when our own result and the reference differ by more than the other circuits do.
- **Do not guess what the other side knows.** The main process guessed which project the window had, from the calls to open and save. A failed open made the guess wrong, and a stranger's code was built without the question (D102). One extra message says it plainly.
- **Do not look as often as the thing blinks.** Playwright looks once a second when it waits, and our LED blinks once a second, so a test could see "on" every time for 20 seconds. Look at an odd interval (`BLINKING` in the window tests).
- **"Works offline" must be tested with old files.** Searching libraries worked right after the list was downloaded and failed an hour later (D94). The test uses a list that is three days old now.
- **Give the tester the claims, not the code's story.** The third independent tester found five faults in a version whose own 650 tests all passed. Most were about what Anu *says*, not what it calculates.
- **A test that fails now and then is worth an hour.** Two did. One was only a test measuring too early; the other had found a real fault: Anu ignored a click on the close button.

- **A limit on real time fails on a busy computer.** Two simulator tests failed in 4 of 6 runs while other programs were working. The simulator was right; the tests measured one single worst moment. A test about time should measure a share or an average, and still fail when the code is broken (we broke it on purpose: 3.9 against a limit of 0.3).
- **`command | tail` hides a failure.** The first installer build failed, but the exit code belonged to `tail`. Print the exit code of the command itself.
- **An average can hide a wrong model.** The motor circuit's average current stayed within 3% even with a coil twice as big. Compare the lowest and highest values too.
- **The same person writes the same mistake twice.** The Zener diode was wrong, and its test used the same wrong formula, so it passed. A test needs its number from the datasheet, not from the code.
- **Test what surrounds the core.** Undo, files and the sandbox held up. Work was lost in the glue: a field still being typed in, a delete that failed, a dialog that was cancelled.
- **A fresh reviewer finds what the builder does not.** The reviewers who had only the claims and the code found the supply limit and stopped-clock problems in the trial engine. The builder's own report did not mention them.

## 2026-09-18

- **"All tests pass" doesn't mean "useful".** After the fix plan, every button worked and 220 tests passed, but the owner's own testing showed it was still a demo: a DC-only simulator, boards drawn as rectangles, box-built 3D. Stability and usefulness are different goals; the roadmap now has a "Done when" per phase that describes real use.
- **Line links in docs rot.** 30 `#L123` links in FIX_PLAN still pointed inside their files but at the wrong code, and the link test only checks that the line exists. Link to files, or to headings, not to line numbers.
- **Renumbering issue codes with `sed` can hit old codes.** Renaming the new "B1–B6" to D49–D54 also changed 4 old test names that really were B1/B3. Check the diff after any bulk rename.
- **Prove a new test fails on the old code.** Running the new tests on a clean copy of the last commit (`git archive HEAD`) showed all 7 fail before the fix, without touching the working tree.
- **Parallel agents must not run the browser tests** while others edit files: Vite reloads the page mid-test. Agents run lint and `node` checks only; the full suite runs once at the end.
- **Free tiers hide bills in details.** Heroku needs a card, Firebase phone login needs a card, and domains renew at full price after year 1. Hence the no-card rule.

## From the fix plan (#0–#32)

- **A forgotten `window` global is a runtime crash, not a build error** (A1). ES modules make it a build error (ADR 0003).
- **Measure before claiming.** Several notes in FIX_PLAN had to be corrected after measuring (E15's "real cost", D3's "parts added twice"). Write down what was measured, not what was assumed.
- **Hidden canvases are 0×0.** Anything sized from its box must re-measure when shown (D3, D35): use a `ResizeObserver`.
- **Headless Chrome renders 3D in software**, so timers run slowly under load. Wait for conditions, never for fixed times (E13, E17).
