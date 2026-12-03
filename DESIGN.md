# Fianchetto, Design Direction

> **Provenance:** this direction (name, palette, typography, layout) was chosen by the assistant during the build, not specified by the user. It is internally consistent and was used as a working brief, not as a user-sanctioned brief. Treat it as a starting point to react to, not as settled branding.

## Identity

- **Product:** Fianchetto, a local-first chess analysis board. A person pastes a game or a FEN, Stockfish 19 evaluates it in their browser, and the page doubles as a study desk for the moves.
- **Audience:** chess players replaying or dissecting their own games, roughly club level and above. Comfortable with PGN, FEN, and centipawn jargon, but the board must never get in their way.
- **Register:** a serious analysis workbench with the warmth of a lamplit study. Dense data where it belongs (engine lines, explorer), quiet space everywhere else. The board is the visual anchor; everything else frames it.

## Voice

Terse and factual. The UI states what happened and what to do next ("PGN could not be parsed at move 24"; "No games in the explorer for this position"), never congratulates, never threatens, never markets.

## Dial: ENERGY 2 / RHYTHM 2 / MOTION 1

- ENERGY 2. Poised and confident, like a good annotator. No animations beyond the board's move animation and micro-transitions on hover/press. No counters, no glow.
- RHYTHM 2. Three panels with distinct densities: dense monospace engine lines with a prominent best-move chip, a ledger-like move list with pill move tokens, a tabular explorer. They share spacing tokens, not identical cards.
- MOTION 1. Board animation and focus-visible transitions only. `prefers-reduced-motion` disables both.

## Palette (2 cores + 1 accent)

Core 1: warm graphite (background workbench). Core 2: cream (board light square, primary text surfaces).
Accent: analysis green (#81b64c dark theme, #5c8f2b light theme). Green appears on: the wordmark full stop, focus rings, the active tab, the best-move chip and arrow, the eval graph stroke, current explorer/engine datum, and the current move in the list. If green is everywhere it is nowhere.

Dark (default): bg #262421, panel #312e2b, panel-2 #3a3733, panel-3 #45423e, line #403d39, line-soft #35322f, text #e8e6e3, muted #a8a49f, faint #7d7a75.
Light: bg #f2f1ee, panel #ffffff, panel-2 #ecebe8, panel-3 #dfdcd8, line #d9d6d1, text #2b2a27, muted #66635e.
Board: light #ebecd0, dark #739552. Last move/selected: yellow-green at ~45–55%. Check: radial red. Move dots: dark neutral.

## Typography

- Wordmark and UI headings: system-ui, heavy weight, tight tracking. The wordmark uses a solid full stop in the accent color.
- Body and controls: system-ui.
- Engine lines, FEN, evals: ui-monospace.
- Panel section labels: uppercase system-ui, wide tracking, small size.

Density is the point: a 13–14px UI body, 12px mono, generous line height in the move list.

## Components

- **Best-move chip** (engine panel): accent-filled rounded chip with the engine's top move in mono, glued to a quiet score. Clicking plays the move. This is the single most prominent action shortcut on the analysis surface.
- **Opening pill** (moves panel): a small pill above the move list showing the local book's ECO chip + opening name for the position; appears only when the book knows the line. The bundled book covers the full ECO corpus (generated from the CC0 chess-openings dataset) and matches by resulting position, so transpositions resolve to the same name.
- **Move list**: numbered ledger with pill move tokens; the current token is filled with the accent.
- **Buttons**: rounded rectangles; primary actions in the accent with dark ink text; secondary in panel-2 with hairline borders.
- **Tabs** (engine / explorer / editor): quiet text tabs; the selected tab is an accent pill.
- **Broadcasts button** (header): a quiet ghost button opens the full-screen broadcasts arena; inside it, searchable event cards, a round view with small boards, per-board evaluation gauges, ECO chips, think-time readouts, an All / Live / Finished filter, ticking clocks, status chips and one-click analysis actions keep the workbench register rather than becoming a marketing page. Clicking any board opens the game view: a focused spectate layout (event rail, board with vertical eval bar and flip control, player bars with initials avatars, federation badges and ticking centisecond clocks, Stockfish panel with on/off toggle and principal variations, move list with per-move eval chips, key moments from feed annotations, evaluation sparkline with drag-to-seek, masters opening explorer with most-played moves and top games) reachable at `#broadcasts/game/{roundId}/{gameId}`.

## Layout

- Header: wordmark left, Broadcasts + theme segmented control + About right, 1px hairline below.
- Broadcasts arena: fixed full-screen overlay, sticky top bar, hero + search on the list view; round view uses a responsive grid of 238px+ board cards with last-move highlighting and dark clock pills.
- Main grid (≥1100px): moves/graph column 320px | board column flexible | tools column 380px. Below that: board first, tools stack; <780px single column with board full-bleed.
- Board frame: generously rounded corners, shadow-cast onto the workbench.
- Footer: one hairline, data sources and license attribution, keyboard hints.

## What this deliberately avoids

No gradients except the board's inherited check radial, no glassmorphism, no bento grids, no badge capsules on the board itself, no animation beyond MOTION 1, no stock chess imagery, no marketing copy. The board is the artwork.
