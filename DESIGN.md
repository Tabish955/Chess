# Fianchetto, Design Direction

> **Provenance:** this direction (name, palette, typography, layout) was chosen by the assistant during the build, not specified by the user. It is internally consistent and was used as a working brief, not as a user-sanctioned brief. Treat it as a starting point to react to, not as settled branding.

## Identity

- **Product:** Fianchetto, a local-first chess analysis board. A person pastes a game or a FEN, Stockfish 19 evaluates it in their browser, and the page doubles as a study desk for the moves.
- **Audience:** chess players replaying or dissecting their own games, roughly club level and above. Comfortable with PGN, FEN, and centipawn jargon, but the board must never get in their way.
- **Name origin:** the fianchetto, developing a bishop onto the long diagonal. The long diagonal is the page's one geometric motif: thin rules at 45 degrees in hairlines, and the brass full stop after the wordmark. Nothing else repeats.

## Voice

Terse and factual. The UI states what happened and what to do next ("PGN could not be parsed at move 24"; "No games in the explorer for this position"), never congratulates, never threatens, never markets.

## Dial: ENERGY 1 / RHYTHM 2 / MOTION 1

- ENERGY 1. Calm workbench. No entrance animations, no counters, no glow. The one moving thing during play is the board's 180ms move animation.
- RHYTHM 2. Three panels with distinct densities: dense monospace engine lines, a ledger-like move list, a tabular explorer. They share spacing tokens, not identical cards.
- MOTION 1. Board animation and focus-visible transitions only. `prefers-reduced-motion` disables both.

## Palette (2 cores + 1 accent)

Core 1: warm ink (background workbench). Core 2: bone/cream (board light square, text).
Accent: brass (#d5a94e dark theme, #8a6a1f light theme). Brass appears only on: the wordmark period, focus rings, the eval bar, the current explorer/engine datum, and the last-move highlight. If brass is everywhere it is nowhere.

Dark (default): bg #171512, panel #201d18, panel-2 #27241e, line #37332a, line-soft #2a2721, text #ece7d9, muted #a89f8d, faint #7e7769.
Light: bg #f2eee3, panel #fcfaf2, panel-2 #ebe7da, line #d8d2c0, text #211d15, muted #6d6759.
Board: light #e9dec7, dark #56684d (deep felt). Last move/selected: brass at 40–55%. Check: radial red.

## Typography

- Wordmark and section labels: Georgia (system serif), uppercase tracking on labels, italic sparingly.
- Body and controls: system-ui.
- Engine lines, FEN, evals: ui-monospace.

Density is the point: a 13–14px UI body, 12px mono, generous line height in the move list only.

## Layout

- Header: wordmark left, theme segmented control + About right, 1px hairline below.
- Main grid (≥1100px): moves/graph column 320px | board column flexible | tools column 380px. Below that: board first, tools stack; <780px single column with board full-bleed.
- Footer: one hairline, data sources and license attribution, keyboard hints.

## What this deliberately avoids

No gradient heroes, no glass, no bento, no badge capsules, no sparkline gradients in the eval graph (a single 1.5px accent stroke with a flat 10% fill), no stock chess imagery. The board is the artwork.
