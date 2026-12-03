# AGENTS.md

## What this repo is

A learning project: a Pac-Man clone in vanilla JS/HTML/CSS, used to practice **spec-driven development**. No build step, no dependencies, no package manifest, no tests, no CI. Open `src/index.html` directly in a browser to run it.

## Development workflow (the point of the repo)

Changes are meant to go through the two repo-local skills in `.agents/skills/`:

- `/spec <description>` — writes a spec to `specs/NN-slug.md` in `Draft` state. Never writes code. Asks clarifying questions first; do not skip them. Language must match the user's prompt (the project's docs/UI are in Spanish).
- `/spec-impl <NN-slug>` — only works on specs whose state means "Approved" (any language, e.g. `Aprobado`). Creates/switches to branch `spec-NN-slug`, then implements the plan step by step, pausing after each step for diff review. Committing is off by default; controlled by `specs/.spec-config.yml` (`AutoCreateBranch`, `AutoCommitSteps`).

For ordinary coding tasks outside a spec, still follow the spec conventions: implement only what was agreed, pause for review, don't commit unless asked.

Conventions when authoring specs come from `.agents/skills/spec/template.md`: one-sentence objective, explicit Scope in/out, boolean acceptance criteria, a Decisions section (yes/no with reasons), and a final "what is NOT in this spec" reminder. Do not invent filenames or decisions the user did not confirm.

## Architecture (not obvious from filenames)

The JS files are loaded as plain scripts in a fixed order in `src/index.html` and communicate through **global variables on `window`** — there are no ES modules or imports. Order matters: `maze.js` → `game.js` → `render.js` → `main.js`.

- `src/js/maze.js` — exports globals `MAZE`, `TUNNEL_ROW`, `PACMAN_START`, `GHOST_STARTS`. The map lives as 31 strings of 28 chars and is parsed into numeric tiles: `#`=1 wall, `.`=2 dot, `-`=3 ghost-door pen, space=0 open. `MAZE` is pristine; never mutate it. Origin is top-left; tunnel row is 14 (open at both edges); Pac-Man starts at (13,23).
- `src/js/game.js` — state + rules. Exports `createGame`, `update`, `DIRS` on `window`. `createGame()` copies `MAZE` into `game.grid` (this copy is what gets mutated as dots are eaten). Ghost `kind` is `'hunter'` (greedy Manhattan chase) or `'random'`. Movement is fractional (`Pacman 0.125`, ghosts `0.1` cells/frame) and decisions only happen when an actor is grid-aligned.
- `src/js/render.js` — exports `draw(ctx, game, frame)`. Draws from `game.grid`, not `MAZE`, so eaten dots disappear. `TILE` is 20px, matching the canvas (28×20=560 wide, 31×20=620 high).
- `src/js/main.js` — entrypoint: DOM refs, arrow-key input (sets `pacman.nextDir`), overlays (`start` / `won` / `lost`), and the `requestAnimationFrame` loop. Calls the globals above.

Key invariants to preserve: coordinate system in cells with origin top-left; tunnel wrap only on row 14; door (tile 3) blocks Pac-Man but not ghosts; `resetPositions()` restores start cells after a life is lost.
