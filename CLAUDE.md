# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project

Vanilla Tetris implementation: no build step, no package manager, no dependencies. Three files: `index.html` (DOM/canvas), `style.css` (dark/retro theme), `game.js` (all game logic, ~300 lines).

## Running

Open `index.html` directly in a browser, or serve statically (e.g. `npx serve .`, `python3 -m http.server 8000`). No build/lint/test commands exist in this repo.

## Architecture (`game.js`)

- **Board**: `ROWS × COLS` matrix; each cell is `0` (empty) or a color index `1-7` identifying the locked piece type.
- **Pieces**: `PIECES` array of square matrices (index 0 unused). `rotateCW` rotates via transpose + row reversal.
- **Collision**: `collide(shape, ox, oy)` checks board bounds and overlap with locked cells.
- **Wall kicks**: `tryRotate()` rotates then tries offsets `[0, -1, 1, -2, 2]` until a non-colliding position is found.
- **Game loop**: `loop(ts)` runs via `requestAnimationFrame`, accumulates elapsed time in `dropAccum`, drops the piece one row when `dropAccum >= dropInterval`.
- **Locking**: `lockPiece()` → `merge()` writes the piece into `board`, then `clearLines()`, then `spawn()` (current piece becomes `next`, new `next` is generated via `randomPiece()`).
- **Scoring**: `LINE_SCORES = [0, 100, 300, 500, 800]` multiplied by `level`; hard drop adds 2 pts/row, soft drop 1 pt/row.
- **Leveling**: level increases every 10 lines; `dropInterval = max(100, 1000 - (level - 1) * 90)` ms.
- **Ghost piece**: `ghostY()` projects the current piece straight down to its landing row; drawn at `globalAlpha = 0.2`.
- **Game over**: triggered in `spawn()` when a freshly spawned piece immediately collides.

All game state lives in module-level `let` variables (`board`, `current`, `next`, `score`, `lines`, `level`, `paused`, `gameOver`, etc.) — there is no state management framework.

## Tunable constants (top of `game.js`)

`COLS`, `ROWS`, `BLOCK`, `COLORS`, `LINE_SCORES`, initial `dropInterval`. If `COLS`/`ROWS`/`BLOCK` change, update the `<canvas id="board">` `width`/`height` in `index.html` to match (`COLS × BLOCK` and `ROWS × BLOCK`).
