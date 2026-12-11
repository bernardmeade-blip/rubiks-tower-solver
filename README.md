# Rubik's Tower Solver

An interactive 3D simulator and solver for the shape-shifting 2×2×4 Rubik's
Tower.

The project is built around a physical puzzle engine rather than a fixed matrix
of face colours. Every piece has a stable identity, position, orientation,
geometry, and attached stickers. Moves are checked for mechanical legality and
collision before they are committed, and every proposed solution is replayed
through the same simulator before it is shown to the user.

## Current features

- Interactive Three.js tower with camera rotation and zoom
- Physically modelled 2×2×4 pieces and shape-changing turns
- Move legality and rotational-path collision checks
- Sticker colour entry with automatic colour-scheme analysis
- Simulator-verified mapped-colour solving
- Legal random scrambles
- Undo, redo, manual solution stepping, play, pause, and replay
- Diagnostics for piece positions, orientations, stickers, legal moves, and
  shape signatures
- Automated engine, solver, rendering, and deployment-artifact tests

The 2×2×4 simulator has been compared manually with a physical Rubik's Tower.
The 2×2×3 option is retained as a future phase and is not yet implemented.

## Project structure

```text
app/             React interface, Three.js viewport, and background search
tower-engine/    UI-independent physical puzzle engine and solver boundary
tests/           Rendered application checks
worker/          Cloudflare-compatible server entry point
```

The authoritative puzzle state lives in `tower-engine/`. Rendering derives its
transforms from that state; animation is not a second source of puzzle truth.

## Run locally

Prerequisites:

- Node.js 22.13 or newer
- Linux or Windows Subsystem for Linux (WSL)

```bash
git clone https://github.com/bernardmeade-blip/rubiks-tower-solver.git
cd rubiks-tower-solver
npm ci
npm run dev
```

Open the local address shown by Vite.

## Static build & GitHub Pages

The simulator and WASM solver run entirely in the browser, so the app can also
be built as a static site (including on Windows without WSL) and published to
GitHub Pages via `.github/workflows/deploy-pages.yml`:

```bash
npm run build:pages
npm run preview:pages
```

## Test

Run the engine, solver, build, artifact, and rendered-page checks:

```bash
npm test
```

Run only the physical engine and solver tests:

```bash
npm run test:engine
```

## Technical status

The solver currently uses `cubing.js` search as an internal search component.
It does not treat that library as the authority on physical legality: generated
moves must pass the tower simulator and the completed sequence must satisfy the
simulator's solved-state validation.

The repository intentionally omits the deployment-specific
`.openai/hosting.json` file. Local development and tests work without it.

## Licence

No open-source licence has been selected yet. The source is public for
inspection, local testing, and project discussion; broader reuse and
redistribution terms will be clarified when a licence is added.

Rubik's is a trademark of its respective owner. This is an unofficial fan
project.
