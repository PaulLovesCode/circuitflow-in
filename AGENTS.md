# AGENTS.md

## What this project is
CircuitFlow is a local, educational circuit solver for Basic Electrical Engineering and Network Theory. It lets a student draw or import a circuit, solve it with deterministic circuit equations, and see each simplification step as an animated schematic (the "pen-and-paper" method, made visual).

Built by Paul.

## Core product rules
- **Deterministic math, not AI math.** The solver in `src/engine.js` computes results using circuit equations (MNA, loop/mesh, reduction, theorems). AI is never used for calculations.
- **AI is optional and review-first.** Gemini image recognition (`src/recognition.js`) extracts a *candidate* circuit from an image. The user must review/edit before importing. It requires a local `GEMINI_API_KEY` and the server.
- **ngspice is optional.** External DC/AC verification runs only when ngspice is installed/configured.
- **Local-first.** No npm dependencies, no database, no paid service required for the core solver/editor.

## Commands
```sh
npm test          # run automated tests (node --test)
npm run build     # copy src assets to dist/
npm start         # build + start local server at http://localhost:3000
npm run dev       # same as start
```

## Source layout
```text
src/
  index.html        Landing page (marketing/intro)
  app.html          Workspace UI (the actual solver/editor)
  landing.css       Landing page styles
  style.css         Workspace styles
  app.js            Workspace UI logic, state, rendering, exports
  engine.js         Deterministic circuit analysis/solving
  schematic.js      SVG schematic rendering, routing, layout
  recognition.js    Server-only Gemini image recognition
  spice.js          SPICE netlist generation + result comparison
scripts/
  build.mjs         Copies public assets to dist/
  serve.mjs         Local Node HTTP server + /api endpoints
  verify-spice.mjs  Optional ngspice subprocess
tests/              Node test files (*.test.mjs)
```

## UI / design notes
- The frontend is plain HTML/CSS/JS (ES modules). No framework, no bundler.
- Landing page = `index.html` + `landing.css`. Workspace = `app.html` + `style.css` + `app.js`.
- Visual direction: warm "instrument" look — paper/ink palette, copper accent, serif headlines, mono for values, calm and precise (not generic SaaS purple/gradient).
- Keep the UI accessible: visible focus, readable contrast, keyboard support, reduced-motion respect.
- **Do not rename or remove element IDs used by `src/app.js`.** The app wires behavior by `id` (see the `$('...')` usages). If you change markup, preserve the IDs or update JS accordingly.
- Schematic colors live in `src/schematic.js` (`color()` / SVG strokes); keep them legible on the dark canvas.

## Engineering guardrails
- Don't break the solver. Changes to `engine.js`/`schematic.js` behavior should be covered by tests.
- Keep the app working without Gemini/ngspice configured.
- The server is local-only by design (host checks, no CORS). Don't weaken that without reason.
- Prefer small, verifiable changes. Run `npm test` and `npm run build` after edits.
- When adding files to `src/` that must be served, update both `scripts/build.mjs` and `scripts/serve.mjs`.

## Product context
CircuitFlow's signature feature is progressive animated simplification: original circuit -> intermediate reductions/equations -> final answer, with current flow and waveforms. Supported scope is linear ideal lumped components (R, L, C, V, I, wire), DC/AC phasor/transient, with explicit limitations documented in README.
