import { game } from '../src/game';
import { uciLineToSan } from '../src/pv';
import { whitePov, formatWhiteScore, winProbability } from '../src/engine';
import { captures, pieceCount, STARTING_FEN } from '../src/fen';
import { tablebaseEligible } from '../src/tablebase';

let failures = 0;
function check(name: string, condition: boolean, detail?: string): void {
  if (condition) {
    console.log(`PASS ${name}`);
  } else {
    failures += 1;
    console.log(`FAIL ${name}${detail ? ` - ${detail}` : ''}`);
  }
}

const samplePgn = `[Event "Test Match"]
[Site "Somewhere"]
[Date "2026.12.02"]
[Round "1"]
[White "Alice"]
[Black "Bob"]
[Result "1-0"]

1. e4 e5 (1... c5 2. Nf3 d6 3. d4 cxd4 { najdorf-ish } ) 2. Nf3 Nc6 3. Bb5 a6 $1 4. Ba4 Nf6 1-0
`;

const loaded = game.loadPgn(samplePgn);
check('PGN loads', loaded.ok, !loaded.ok ? loaded.error : undefined);
check('headers kept', game.headers.get('White') === 'Alice' && game.headers.get('Event') === 'Test Match');
check('mainline length', game.mainline().map(n => n.san).join(' ') === 'e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6');
const e4 = game.root.children[0];
const variation = e4?.children[1];
check('variation parsed', variation?.san === 'c5', variation?.san);
const nf3 = variation?.children[0];
const d6 = nf3?.children[0];
const cxd4 = d6?.children[0]?.children[0];
check('variation nested + comment', d6?.san === 'd6' && cxd4?.comment === 'najdorf-ish', `d6=${d6?.san} comment=${cxd4?.comment}`);
check('NAG parsed', game.mainline().find(n => n.san === 'a6')?.nags[0] === 1);
check('result from headers', game.result() === '1-0');

const exported = game.exportPgn();
console.log('--- exported PGN ---');
console.log(exported);
const reparsed = game.loadPgn(exported);
check('exported PGN re-parses', reparsed.ok, !reparsed.ok ? reparsed.error : undefined);
check(
  'round trip mainline',
  game.mainline().map(n => n.san).join(' ') === 'e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6',
);
const reloadedVar = game.root.children[0]?.children[1];
check('round trip variation', reloadedVar?.san === 'c5' && reloadedVar.children[0]?.san === 'Nf3');
check('round trip comment', reloadedVar?.children[0]?.children[0]?.children[0]?.children[0]?.comment === 'najdorf-ish');

// Illegal PGN
const bad = game.loadPgn('1. e4 e5 2. e5');
check('illegal SAN rejected', !bad.ok);

// Empty input
check('empty input rejected', !game.loadPgn('   ').ok || !game.loadPgn('').ok);

// Move construction via UCI
game.reset();
game.playUci('e2e4');
game.playUci('e7e5');
game.playUci('g1f3');
check('uci moves', game.mainline().map(n => n.san).join(' ') === 'e4 e5 Nf3');
check('SAN for explorer', uciLineToSan(game.activeNode().fen, ['g8f6'], 1)[0] === 'Nf6');

// Legality guard
const illegal = game.playUci('e2e4'); // pawn already gone
check('illegal move ignored', illegal === null);

// Castling UCI
game.reset();
for (const uci of ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1c4', 'g8f6']) game.playUci(uci);
const beforeCastle = game.activeNode().fen;
game.playUci('e1g1');
check('castling applied', game.activeNode().fen.split(' ')[0].endsWith('RNBQ1RK1'), beforeCastle);

// Promotion
game.reset(undefined, '8/P7/8/8/8/8/k6K/8 w - - 0 1');
game.playUci('a7a8q');
check('promotion SAN', game.activeNode().san === 'a8=Q' || game.activeNode().san === 'a8=Q+');

// Scores
check('whitePov cp black to move', whitePov('cp', 150, 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1') === -150);
check('whitePov cp white to move', whitePov('cp', 150, STARTING_FEN) === 150);
check('formatWhiteScore positive', formatWhiteScore('cp', 234, STARTING_FEN) === '+2.34');
check('formatWhiteScore mate negative', formatWhiteScore('mate', 3, 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1') === '-M3');
check('winProbability equalish', Math.abs(winProbability(0) - 0.5) < 1e-9);
check('winProbability positive', winProbability(300) > 0.75);

// Captures
const afterTrade = 'rnbqkbnr/ppp1pppp/8/3P4/8/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1';
const caps = captures(afterTrade);
check('captures count', caps.byWhite.length === 1 && caps.byBlack.length === 0);
check('material diff +1 for white', caps.diff === 1);
const noCaptures = captures(STARTING_FEN);
check('no captures at start', noCaptures.byWhite.length === 0 && noCaptures.byBlack.length === 0 && noCaptures.diff === 0);
const upAQueen = captures('rnb1kbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1');
check('material diff for white up queen', upAQueen.diff === 9);

check('pieceCount start', pieceCount(STARTING_FEN) === 32);
check('tablebase eligible endgame', tablebaseEligible('8/8/8/8/8/8/6k1/4K2q w - - 0 1'));
check('tablebase ineligible start', !tablebaseEligible(STARTING_FEN));

// Reset clears tree
game.reset();
check('reset clears', game.mainline().length === 0 && game.activeNode().parent === null);


/* ---------- Local opening book ---------- */
import { Chess } from 'chessops';
import { parseFen } from 'chessops/fen';
import { parseUci } from 'chessops';
import { openingForMoves, OPENING_LINES, OPENING_BOOK_SIZE } from '../src/openings';
import { STARTING_FEN } from '../src/fen';

{
  let allLegal = true;
  let longestSeen = 0;
  for (const line of OPENING_LINES) {
    longestSeen = Math.max(longestSeen, line.length);
    const setup = parseFen(STARTING_FEN);
    if (setup.isErr) { allLegal = false; break; }
    const pos = Chess.fromSetup(setup.value);
    if (pos.isErr) { allLegal = false; break; }
    for (const uci of line) {
      const move = parseUci(uci);
      if (!move || !pos.value.isLegal(move)) {
        console.log(`ILLEGAL BOOK LINE: ${line.join(' ')} (failing at ${uci})`);
        allLegal = false;
        break;
      }
      pos.value.play(move);
    }
    if (!allLegal) break;
  }
  check('every opening book line is legal chess', allLegal);
  check('opening book has full ECO coverage', OPENING_BOOK_SIZE >= 3000, `size=${OPENING_BOOK_SIZE}`);
  check('opening book reaches specific lines', longestSeen >= 20, `longest=${longestSeen}`);
  check('englund gambit detected', openingForMoves(['d2d4', 'e7e5'])?.name.includes('Englund Gambit') ?? false);

  const join = (moves: string[]) => moves.join(' ');
  check('sicilian detected', openingForMoves(['e2e4', 'c7c5'])?.name.includes('Sicilian') ?? false);
  check('najdorf wins over plain sicilian', openingForMoves(['e2e4', 'c7c5', 'g1f3', 'd7d6', 'd2d4', 'c5d4', 'f3d4', 'g8f6', 'b1c3', 'a7a6'])?.name.includes('Najdorf') ?? false);
  check('italian detected', (openingForMoves(['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1c4'])?.name ?? '').includes('Italian'));
  check('ruy lopez detected', (openingForMoves(['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1b5'])?.name ?? '').includes('Ruy Lopez'));
  check('qgd detected', (openingForMoves(['d2d4', 'd7d5', 'c2c4', 'e7e6'])?.name ?? '').includes("Queen's Gambit Declined"));
  check('catalan detected', (openingForMoves(['d2d4', 'g8f6', 'c2c4', 'e7e6', 'g2g3'])?.name ?? '').includes('Catalan'));
  check('empty line has no match', openingForMoves([]) === null);
  void join;
}

console.log(failures === 0 ? "\nALL TESTS PASS" : `\n${failures} FAILURES`);
process.exit(failures === 0 ? 0 : 1);
