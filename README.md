# CircuitFlow

A local educational circuit solver for Basic Electrical Engineering and Network Theory. Draw or import a circuit, solve it with deterministic equations, and step through the simplification the way you would on paper — with the intermediate schematics, formulas, and current flow shown at each stage.

Built by Paul.

**Open the app:** run `npm start` and visit `http://localhost:3000` (landing page) or `http://localhost:3000/app.html` (workspace).

## Quick start — Windows 11

1. Extract `CircuitFlow-v1.0.zip`.
2. Install Node.js 20 or later from https://nodejs.org/ if it is not installed. A current LTS release is recommended.
3. Open the extracted `CircuitFlow` folder and double-click `Start-CircuitFlow.bat`. Keep the terminal open.
4. Open http://localhost:3000 in your browser. Wait for the terminal to display the address.
5. To stop the application, press Ctrl+C in the terminal.

No npm dependencies, database, paid service, or API key are required for manual drawing, DC, AC, transient, calculations, or animations.

### Terminal method (Windows, macOS, Linux)

```sh
npm test
npm start
```

Open http://localhost:3000. Run `npm run build` to generate the static browser files in `dist/`. The static files need a local HTTP server; do not double-click index.html, because ES modules need HTTP. A static-only host can use the manual solver, but Gemini and optional ngspice require a server. The included server is intentionally local and is not production deployment infrastructure.

## Using CircuitFlow

- Open the workspace (from the landing page, or directly at `/app.html`). Start with any of the seven included examples, or click **New circuit**.
- Choose **Junction**, click the grid, then choose the component type and click its two terminal junctions. Click an element in edit mode to change its signed value, terminals, phase, or remove it. Drag junctions, zoom, and use auto arrange to refine the layout. An ideal wire joins electrical nodes; a wire crossing is not a junction unless nodes are connected.
- Select DC, AC (RMS phasor), or transient analysis. Choose an analysis method, target component, and quantity. Press **Solve circuit**.
- Use the timeline, Previous/Next, Play/Pause and speed controls to see each calculation and corresponding circuit. Click a particular branch or node to inspect voltage, current and other values. The final stage returns to the original circuit.
- The waveform pane shows two AC cycles or the computed time samples for the selected target. AC animation is deliberately slowed rather than shown at real-time line frequency.
- The browser saves the circuit locally. Export a project JSON to keep a portable copy. SVG schematic and standalone HTML solution report exports are available in the Export menu; the SPICE netlist is in the verification panel.

## Release features

| Milestone | Delivered in v1.0 |
| --- | --- |
| v0.1 | Interactive schematic, DC linear solver, series/parallel calculation stages |
| v0.2 | Candidate circuit extraction via Gemini, review and import workflow, automatic layout, current particles, animated transitions |
| v0.3 | Star/delta conversions, modified nodal equations, independent loop-current solver and stage explanations |
| v0.4 | Thevenin, Norton, superposition and DC maximum transfer for a selected passive load |
| v0.5 | RLC phasor AC, magnitude/phase and RMS values, RC/RL/RLC step responses and graphs |
| v0.6 | Optional independent ngspice DC/AC comparison, safe SPICE netlist generation, Kirchhoff and energy-balance residuals |
| v1.0 | Integrated local UI, editor, examples, import/export, verification, keyboard controls, launcher and tests |

## Optional image recognition (Gemini)

1. Obtain a Gemini API key from https://aistudio.google.com/apikey. Review your project's quota, pricing and data terms before use.
2. Copy `.env.example` to a new file called `.env` in the CircuitFlow root (not `.env.txt`).
3. Edit that local file and enter your key:

```dotenv
GEMINI_API_KEY=YOUR_KEY_HERE
GEMINI_MODEL=
NGSPICE_PATH=
PORT=3000
```

4. Restart the server. Choose **Import image**, select a PNG, JPEG or WebP (8 MB maximum), enter any question text, then click **Recognize circuit**.
5. Review the preview, values, phase, electrical connections, source polarity, and target. Edit the candidate JSON if needed and click **Import reviewed circuit**. You can then edit the schematic and solve the result.

The backend discovers compatible models available to the key, prefers Flash models, and tries another discovered model on a 404. Set GEMINI_MODEL to an explicitly enabled multimodal model if desired; model availability may change. The key is sent only as an HTTPS request header to Google and is never included in browser assets, reports or the ZIP. The selected image and entered note are sent to Gemini when recognition is requested. The local server does not save images. Never publish .env or include personal/confidential diagrams without checking the provider's data policy. AI extracts the circuit; it does not calculate the answer. A candidate may contain recognition errors and must be reviewed.

Docs: https://ai.google.dev/gemini-api/docs/image-understanding and https://ai.google.dev/gemini-api/docs/structured-output.

## Optional ngspice verification

Manual/offline analysis includes KCL, energy-balance and an independently assembled loop-current solution where applicable. For external verification, install ngspice from https://ngspice.sourceforge.io/download.html and add it to PATH or set `NGSPICE_PATH` in .env to its full executable path (for example `C:\ngspice\bin\ngspice.exe`). Restart the server. Solve a DC or AC circuit and press the ngspice verification button. The local backend creates a temporary netlist, runs batch ngspice, parses ASCII results, compares voltages and signed branch currents, and deletes the temporary directory.

If ngspice is unavailable, CircuitFlow reports that instead of displaying a simulated pass. Verification is currently DC/AC, not transient; transient netlists can still be exported. The SPICE format can be examined in a text editor. See https://ngspice.sourceforge.io/docs.html.

## Supported scope and limitations

- Linear, ideal lumped components: R, L, C, wires, independent voltage and current sources. Use SI units internally (Ω, F, H, V, A). DC capacitors open; DC inductors short. AC is one shared frequency; use RMS values and phase in degrees.
- The solver uses modified nodal analysis with complex Gaussian elimination. Loop analysis uses an independent fundamental cycle basis, not necessarily the textbook facial-mesh basis for planar drawings. Currents are signed from terminal A to B. Absolute reference potential is explicit; load voltage is A minus B. Ideal wires can have indeterminate individual current, shown as unavailable.
- Series/parallel transformations are exact for supported networks when the equivalent is finite. Auto mode uses a limited delta-star conversion when useful and falls back to equations if further reduction is unavailable. Explicit star/delta applies one suitable transformation. Irreducible networks are solved with MNA rather than forced into invalid series/parallel steps.
- Thevenin/Norton require a valid open-load circuit and a determinate test-source equivalent. An ideal zero-impedance voltage source has no finite Norton equivalent. Superposition uses signed current contributions. Maximum transfer is for positive DC equivalent resistance.
- Time-domain analysis uses fixed-step backward Euler, 250 computed samples by default, with zero initial capacitor voltage and inductor current and ideal DC step sources. It is an approximation; short time constants require a shorter duration or more samples in the engine. There is no adaptive stepping or arbitrary input waveform in this release.
- Transistors, diodes, dependent sources, op-amps, nonlinear and digital simulation, symbolic variables, coupled inductors, mixed frequencies, and arbitrary image-to-topology accuracy are not supported. Singular or conflicting ideal networks are rejected. The editor accepts up to 60 nodes and 100 components. Auto layout is heuristic; densely connected diagrams may require repositioning.
- CircuitFlow uses an original lightweight HTML/CSS/JavaScript editor inspired by the workflow of CircuitVerse, not a direct fork. It does not bundle CircuitVerse, Wokwi or CircuitLab proprietary interface assets or code. Browser-native rendering and Node's local backend keep installation small; there is no separate React or Python service.
- The solution is intended for study, not electrical installation or engineering sign-off.

## Verification and source tree

```sh
npm test
npm run build
```

27 automated tests cover the supplied reference network, DC current/voltage sources, series/parallel reductions, circuit transforms, both equation solvers, theorem equivalents, AC phase, RC/RL transient formulas, RLC responses, wire normalization, invalid circuits, routing, mock Gemini discovery and errors, and a SPICE ASCII fixture. The app was manually exercised in a browser. Real Google recognition needs a user-supplied key; external ngspice execution needs an installed binary. These live external integrations could not be tested in the development environment.

```text
CircuitFlow/
  src/index.html            Landing page
  src/app.html              Workspace (solver/editor UI)
  src/landing.css           Landing page styles
  src/style.css             Workspace styles
  src/app.js                Editor, stages, animation, exports
  src/engine.js             Deterministic electrical analysis
  src/schematic.js          SVG symbols, routes and layout
  src/recognition.js        Server-only Gemini integration
  src/spice.js              Safe netlists and result comparison
  scripts/build.mjs         Static asset builder
  scripts/serve.mjs         Local HTTP and API server
  scripts/verify-spice.mjs  Optional ngspice subprocess
  tests/                    Automated checks
  .env.example              Optional setup template
  Start-CircuitFlow.bat      Windows launcher
  AGENTS.md                 Project context for coding agents
```
