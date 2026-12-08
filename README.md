# AimFixer

A browser-based aim trainer and **conservative** sensitivity advisor. AimFixer measures how you flick, overshoot, settle, and track, then gives you one small, testable sensitivity recommendation — or tells you to hold and build consistency.

Built with TypeScript, HTML5 Canvas, and vanilla DOM/CSS. No runtime dependencies, no account, no telemetry leaves the browser.

```bash
npm install
npm run dev      # http://127.0.0.1:5173
npm run build    # type-check + production build to dist/
npm run test     # 30 unit tests
npm run preview  # preview the production build
```

Requires Node.js 20.19+ (developed on Node 24).

## GitHub Pages

The repository ships with [`.github/workflows/deploy-pages.yml`](.github/workflows/deploy-pages.yml), which tests, builds, and deploys `dist/` to GitHub Pages on every push to `main`. The Vite `base` is relative (`./`), so assets resolve correctly under the project path `/AimFixer/` as well as at a domain root or any static subdirectory.

Target URL: **https://xferrisx.github.io/AimFixer/**

One-time repository setup:

1. Open **Settings → Pages**.
2. Under **Build and deployment**, set **Source** to **GitHub Actions**.
3. Push to `main`, or run **Deploy to GitHub Pages** manually from the Actions tab.

If Pages is not enabled yet, the first deployment job can fail with a Pages configuration error; enable it with the steps above and re-run the workflow. For a manual static upload, `npm run build` produces a self-contained `dist/` folder that can be served from any web root.

## What it does

- **Baseline setup** — game preset, in-game sensitivity, DPI, and mousepad width. Derived eDPI and approximate cm/360 are shown alongside a broad preset comfort band. Baseline inputs are optional; defaults can be used.
- **~3-minute calibration** — 12 short flicks, 12 wide flicks, and 4 smooth-tracking bouts. Works with Pointer Lock for precise motion capture, with a functional browser-cursor fallback.
- **Quick 90-second tune-up** — a shorter mixed practice session.
- **A/B Test Tweak** — two short blocks (current vs. simulated sensitivity change) using the same seeded target sequence, followed by a metric-by-metric comparison.
- **Run reports** — first-flick error, overshoot/undershoot, correction reversals, reaction time, tracking error, estimated lag, consistency, and a decomposed AimFixer Index.
- **Local history** — summarized sessions in `localStorage`, with JSON export and delete. Raw pointer traces are intentionally never persisted.

## Project structure

```text
.github/
  workflows/    GitHub Pages test + build + deploy workflow
public/
  .nojekyll     Keeps static hosting from trying to process the build
src/
  baseline/     Game presets, eDPI/cm-360 math, comfort-band context
  drills/       Plans, deterministic RNG, target placement, trial state machine,
                Canvas renderer, requestAnimationFrame engine
  telemetry/    Pointer Lock wrapper with explicit fallbacks, bounded recorder,
                timestamped pointer/target/click event types
  metrics/      Pure flick, tracking, session, and A/B comparison functions
  advisor/      Rule-based, conservative sensitivity recommendation engine
  storage/      localStorage persistence and session types
  ui/           Home, baseline/tweak/history modals, game HUD, run reports
```

The core measurement and recommendation code is made of pure functions in `metrics/` and `advisor/`, so it can be tested without a DOM, pointer device, or rendering loop.

## Measurement notes

- **Initial flick error** is measured at peak forward progress along the spawn→target axis. That is a practical proxy for the end of the first ballistic movement; using the final click position would hide overshoot.
- **Overshoot/undershoot** is signed peak progress minus target distance. A positive value means the first flick finished beyond the target centre. Ratios are expressed in target radii.
- **Micro-corrections** count meaningful direction reversals near the target after the first approach. Noise and tiny jitter are filtered out.
- **Reaction time** is the first movement of at least 2.5 px along the target direction after the target appears.
- **Committed flicks only:** trials that time out without a click still count against accuracy, but they are excluded from first-flick error, overshoot/undershoot, correction, and recommendation statistics. A timeout is not evidence that your sensitivity is too low.
- **Tracking error** is sampled on a regular 60 Hz grid so pointer-event frequency cannot skew the average. **Tracking lag** is a cross-correlation estimate between target and cursor velocity — it is an estimate, not a frame-perfect measurement.
- Session consistency is the coefficient of variation of first-flick error ratios. High variance, mixed overshoot/undershoot, or too few samples triggers a hold recommendation.

## Advisor guardrails

The recommendation engine is intentionally conservative:

- Holds when fewer than six usable flicks are available.
- Holds when the run is high-variance or overshoot and undershoot are both common.
- Caps recommendations at **±8%**.
- Requires overshoot or undershoot to dominate the signal and point in a consistent direction.
- Treats high accuracy with low correction as evidence to keep the current sensitivity.
- States its confidence, shows the evidence, and includes a "stay skeptical" caveat block.
- Never edits game settings. The Test Tweak mode is a screen-space simulation, not a game engine clone.

## Pointer Lock and fallbacks

AimFixer requests Pointer Lock when a drill starts. If the browser denies or does not support it, the drill continues in cursor mode with a clear status pill and a warning that A/B sensitivity simulation is less reliable. Pressing Escape while locked pauses the run so the measurement clock freezes; the pause panel offers re-lock, cursor mode, or ending the run.

## Privacy

Sessions and baseline settings are stored under:

- `aimfixer.baseline.v1`
- `aimfixer.sessions.v1`

Everything is local. The app makes no network requests at runtime (no fonts, analytics, or remote assets). History can be exported as JSON or cleared from the History modal.

## Tests

`npm run test` covers:

- flick state machine and target placement
- flick metric extraction (clean flick, overshoot correction, undershoot, raw-count projection)
- 60 Hz tracking error and lag estimation
- session aggregation, variance guardrail, and scoring inputs
- conservative advisor directions and hold conditions
- A/B comparison verdicts
- baseline math and nudge caps

## Limitations

AimFixer cannot know your game's exact FOV, acceleration curve, frame pacing, or how you feel on a given day. Browser pointer deltas are not guaranteed raw DPI counts, so cm/360 and comfort bands are approximations. The goal is not a mathematically perfect sensitivity; it is a transparent, repeatable process for making one small change and checking whether it actually helps.

## License

No license has been declared yet. Add one before distributing publicly.
