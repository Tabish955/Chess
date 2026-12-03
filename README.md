# Fianchetto

**Live:** [fianchetto-eosin.vercel.app](https://fianchetto-eosin.vercel.app)

Fianchetto is a local-first chess analysis board that runs entirely in your browser. Stockfish 19 (lite) is compiled to WebAssembly and evaluates the position in this tab. There are no accounts and no server; your games never leave your machine, except for the read-only lookup calls described under [Network calls](#network-calls).

![License](https://img.shields.io/badge/license-GPLv3-blue)

## Features

- Board with legal-move handling, coordinates, sound effects, flip, and keyboard navigation (arrow keys, Home/End, `F` to flip)
- Stockfish 19 (lite) in a Web Worker: eval bar, eval graph, and up to five lines (MultiPV) with click-to-play from the line, depth cap, best-move arrow, and an engine-failure message instead of a silent hang
- Hybrid Lichess cloud eval: when your position is one Lichess has precomputed (marked "cloud" and usually deeper than local), Fianchetto shows it instantly; unknown positions fall back to local Stockfish with no interruption. Toggleable ("Cloud eval")
- Terminal positions (checkmate, stalemate, dead draws) stop the engine with a game-over message instead of spinning forever
- Move tree with variations, comments, and NAGs (`!`, `?`, `!!`, `??`, `!?`, `?!`), PGN import/export (variations included), FEN import/export
- Move input in SAN or UCI (`Nf3`, `exd5`, `O-O`, `g1f3`)
- Local opening book (full ECO encyclopedia, ~3,865 named lines): names the opening being played in the moves panel, works offline, with ECO tags; generated from the CC0 chess-openings dataset and resolved positionally (transpositions included), so off-the-beaten-path lines like the Englund Gambit are detected too
- Opening explorer (Lichess master database, Lichess games with rating/speed filters, or a player's history) with popularity statistics
- 7-piece tablebase verdicts via the Lichess Syzygy service
- Position editor with palette, castling rights, legality check, and one-click analysis
- Blindfold mode: hides the pieces and blurs the engine's suggested continuations; the move list stays readable
- Sampled sound effects (move, capture, castle, promote, check, game over) with generated-tone fallback, and localStorage-persisted preferences
- Simplified "Review my game" pass: runs Stockfish at fixed depth over the main line, flags inaccuracies, mistakes and blunders, and estimates accuracy per side
- Broadcasts arena: searchable live, upcoming and recent tournament broadcasts; round pages show every published board with last-move highlighting, ticking clocks, player ratings/federations and results; one click loads the PGN into the analysis board and live games can keep following on it. Clicking a board opens a full-screen game view with a read-only board, big player bars with initials avatars and federation badges, a live eval bar driven by the feed's published evaluations, a Stockfish panel with on/off toggle and principal variations, a click-to-seek move list with per-move eval chips, key moments from feed annotations, an evaluation sparkline with drag-to-seek, the masters opening explorer with the position's most-played moves and top games, flip-board support and a back-to-live control
- Best-move chip in the engine panel (always visible when the engine has a top line) plus a board arrow
- Illegal moves are rejected at the board layer and the tree layer; the board snaps back to the real position
- Terminal positions (checkmate/stalemate/dead draw) stop the engine and show the result

## Quick start

```sh
npm install
npm run dev        # dev server on 0.0.0.0:5173
npm run build      # production build into dist/
npm run preview    # serve the production build on 0.0.0.0:5173
```

## Verification

```sh
npx tsx scripts/logic-check.ts    # rules/PGN/eval unit checks (no browser)
node scripts/smoke.mjs             # end-to-end check in headless Chromium
node scripts/smoke-broadcast.mjs   # broadcast arena with feed stubbed at the browser boundary
```

`scripts/smoke.mjs` boots the production build in headless Chromium (`@sparticuz/chromium` + `puppeteer-core`) and exercises the board (including illegal-move rejection), engine lines, best-move chip and arrow, PGN import, opening-book detection, SAN input, blindfold, review pass, and the editor. `scripts/smoke-explorer.mjs` does the same for the explorer and tablebase paths with the Lichess endpoints stubbed at the browser boundary. `scripts/smoke-cloud.mjs` stubs the cloud-eval endpoint and verifies the hybrid path: a 404 leaves local Stockfish in charge, a hit is shown as "cloud", and the toggle falls back to local. `scripts/smoke-review.mjs` verifies the review pass attaches badges to a blunder. `scripts/smoke-broadcast.mjs` stubs the broadcast list, round metadata, PGN feed and the masters explorer and verifies the arena end to end: list rendering, search filtering, live board cards, ticking clocks, deep links, one-click loading into the analysis board, per-board evaluation gauges, ECO chips and think times drawn from the PGN feed, the All / Live / Finished board filter, and the game view: board rendering, player bars, avatars, clocks, opening ECO, masters moves, top games, key moments, per-move eval chips, the local engine panel, engine on/off, seeking and back-to-live. Note that direct access to explorer.lichess.ovh / tablebase.lichess.ovh / lichess.org may be blocked in sandboxed environments; the app degrades to an error state with a retry button (explorer/tablebase) or silently falls back to local Stockfish (cloud eval), and the explorer/tablebase paths are covered via the stubbed tests. Smoke: 23 checks, broadcast: 34 checks, all passing; unit: all passing.

Latest Lighthouse run (production build, accessibility and best-practices categories):

- Accessibility: 100
- Best practices: 96 (the only failing audit is `errors-in-console`, caused by the blocked network path to explorer.lichess.ovh in the offline sandbox; the app surfaces an error state + retry instead of crashing)

## Network calls

Fianchetto makes outbound requests of the following kinds. The first three are read-only position lookups carrying only the current FEN; the broadcast endpoints fetch public event data and carry none of your position:

- `https://explorer.lichess.ovh/*` (masters / lichess / player explorer)
- `https://tablebase.lichess.ovh/standard`
- `https://lichess.org/api/cloud-eval?fen=…&multiPv=…` (cloud evaluations for known positions; 404 means "not in the database" and is cached, other failures are not)
- `https://lichess.org/api/broadcast?nb=50`, `https://lichess.org/api/broadcast/-/-/{roundId}` and `https://lichess.org/api/broadcast/round/{roundId}.pgn` (broadcast list, round boards/clocks and PGN feed)

Everything else, including all engine analysis, runs on-device. Cloud eval is purely additive: if the request fails, is disabled, or returns no hit, the local Stockfish worker keeps evaluating the position as before and the UI never waits on the network. With no network, the engine, graph, PGN tools, editor, blindfold, and review pass all work; the explorer and tablebase panels show an explanatory error state with a retry button, the cloud toggle simply never satisfies a lookup, and the broadcasts arena shows a reload-friendly error instead of blocking analysis.

## Honest limitations

- **Review my game is simplified.** It re-runs Stockfish at fixed depth (11) over the main line and derives per-move accuracy from winning-chance swings. It is in the spirit of lichess's accuracy pass, not their model, and will not reproduce their numbers.
- **No persistence of games.** Preferences (theme, coordinates, sound, blindfold, orientation, engine settings) persist in localStorage; game trees do not.
- **No accounts, no collaboration, no database.** Fianchetto is an analysis board, not a chess server, and is not affiliated with Lichess.
- **Engine strength** is Stockfish 19 lite (single-threaded WASM): strong, but not identical to a full Lichess instance.
- **Rating/speed filters** in the explorer are passed to Lichess as documented; Lichess's own indexing quirks apply.
- **Broadcast coverage depends on the public feed.** The arena is stub-verified offline; the live feed, clock precision and round availability are controlled by the broadcast data provider. Clocks are estimated locally between refreshes and may drift by a fraction of a second. Finished games are labelled from the feed's results; Fianchetto does not adjudicate disputes.
- **Opening detection is positional and generated.** `src/openings.generated.ts` is built from the public-domain chess-openings ECO dataset (run `npx tsx scripts/generate-openings.mts <path-to-clone>` to regenerate); it never affects the engine. Positions without any named book move show nothing.
- **Cloud eval is best-effort and stub-verified.** The hybrid (cloud fast path, local Stockfish fallback) is verified end-to-end only by construction and by the offline smoke suite; the live `lichess.org/api/cloud-eval` endpoint cannot be reached from the build sandbox, so its behavior in your browser is inferred from Lichess's documented API, not observed.
- **The .vercel.app domain** (if deployed) is assigned at project creation time and is not user-choosable beyond the name prefix; it may end up suffixed if taken.
- **Design direction is assistant-chosen, not user-specified.** "Fianchetto" as a visual identity (warm graphite workbench, cream and green analysis palette, system-ui wordmark, three-panel layout) was chosen by the assistant; see DESIGN.md. It is consistent and functional, not a user-sanctioned art direction.

## Licenses

Engine: Stockfish (GPLv3). Board: chessground (GPL-3.0). Rules/PGN: chessops (GPL-3.0). Piece set: cburnett (CC BY-SA). Opening/tablebase/cloud-eval and broadcast data: Lichess APIs; the bundled opening book is generated from chess-openings (CC0, public domain), not Lichess data. Sound samples: WintrChess (GPLv3, upstream provenance of the samples is not documented there; see `public/sounds/README.md`). Fianchetto itself is GPLv3.

## Design

See [DESIGN.md](DESIGN.md) for the visual direction. Note that this direction is assistant-chosen, not user-backed.
