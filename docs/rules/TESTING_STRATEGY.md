# Testing

How Anu is tested.

## The rule for every change

- `npm test` passes.
- A fix or feature adds a test that **fails before the change and passes after it**.
- A refactor proves that nothing changed, with a comparison before and after.
- New or changed browser tests run four times in a row with `--repeat-each=4`. Do not edit files while they run: the page reloads.
- Results are reported honestly, failures included.

## Run the tests

```bash
npm run test:anu      # types, unit tests, window tests
npm run test:unit     # Vitest: packages/*/test and apps/*/test
npm run test:window   # Playwright: packages/ui/e2e
npm run test:desktop  # Playwright: the real desktop app, apps/desktop/e2e (needs a screen)
```

| Layer | What it proves |
|---|---|
| Types | The packages agree on the shared contract |
| Document | Commands, undo, nets and files. Hundreds of random editing sessions are undone and redone, and must give the same circuits. Random damaged files must never crash it |
| Disk | Safe saving, outside changes noticed, unsaved work kept apart |
| Simulator | Each circuit against a formula or stored ngspice values, with the limit written down first. Currents add up to zero at every net |
| Parts | Every part has pins on the grid, usable defaults and a source, and the simulator accepts it |
| Window | A person's path in a real browser: place, wire, power on, edit, undo, save, recover, keyboard only, both themes, 1366×768 |
| Virtual boards | Real compiled programs run on the virtual Uno: pins, analog input, PWM, interrupts, serial text, and stopping line by line |
| Ask | Questions and their right answers. Each mistake that is found later is added |
| Desktop | Folders, saving, trust in projects and restarting the simulator; then the same in the real app |
| 3D breadboard | The breadboard joins the same pins as the schematic, for every example and for random circuits |

- **ngspice as the referee:** its largest time step is 1/1000 of the signal's period or less, and the number is checked again at half that step.
- **Speed is measured by hand** before a release, not in the automatic tests, because shared computers are too uneven.
- **The real arduino-cli** is used when it is there; otherwise those tests are skipped and say so. `ANU_TEST_ARDUINO_DATA=<folder>` names the board packs to use, `ANU_TEST_PICO_DATA=<folder>` does the same for the pack of the Raspberry Pi Pico, and `ANU_TEST_NETWORK=1` also tries the real download.
- **The programs the simulator tests run** (`packages/sim/test/programs`) are built once and kept. `build-debug.ts` in that folder builds the one for the debugger again; it needs `ANU_TEST_ARDUINO_DATA`.
- **A window test must not look at a blinking LED at a steady pace:** it can look each time in the same half of the blink. Use uneven or short intervals.
- A sample project from every released version stays in the tests, and must always open.

## Write good browser tests

- **Wait for conditions, not for fixed times.** Use `expect.poll` or `expect(locator)`.
- **Check 3D with model data, not with pixels.**
- **Check styles with computed styles,** not with screenshots.
- A test fails on any error in the console.

## The website demo

`npm run test:website` runs the browser tests of the website in `apps/website`. They use the installed Google Chrome.
