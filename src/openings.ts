/**
 * Local opening book.
 *
 * The line data is generated from the lichess-org/chess-openings dataset
 * (CC0). `openingForMoves` replays the current branch and walks backwards
 * from the latest position, so a named position reached by transposition is
 * still detected. The bundled data covers the full ECO corpus in the dataset,
 * not just a hand-picked common subset.
 *
 * ECO codes follow the usual conventions but are indicative, not authoritative.
 */
import { Chess, parseUci } from 'chessops';
import { parseFen, makeFen } from 'chessops/fen';
import { STARTING_FEN } from './fen';
import { OPENING_BOOK_GENERATED } from './openings.generated';

export interface OpeningMatch {
  eco: string;
  name: string;
}

interface BookEntry extends OpeningMatch {
  ucis: string[];
}

const book: BookEntry[] = OPENING_BOOK_GENERATED.map(([eco, name, moves]) => ({
  eco,
  name,
  ucis: moves.split(' '),
}));

function positionKeyFromFen(fen: string): string {
  return fen.split(/\s+/).slice(0, 4).join(' ');
}

function keyForPosition(pos: Chess): string {
  return positionKeyFromFen(makeFen(pos.toSetup()));
}

function startingPosition(): Chess {
  const setup = parseFen(STARTING_FEN);
  if (setup.isErr) throw new Error(`Invalid start position: ${setup.error}`);
  const pos = Chess.fromSetup(setup.value);
  if (pos.isErr) throw new Error(`Invalid start position: ${pos.error}`);
  return pos.value;
}

// Map named opening positions to the most economical line that reaches them.
// Move-order transpositions converge on the same key.
const byPosition = new Map<string, BookEntry>();
for (const entry of book) {
  const pos = startingPosition();
  let ok = true;
  for (const uci of entry.ucis) {
    const move = parseUci(uci);
    if (!move || !pos.isLegal(move)) {
      ok = false;
      break;
    }
    pos.play(move);
  }
  if (!ok) continue;
  const key = keyForPosition(pos);
  const existing = byPosition.get(key);
  if (!existing || entry.ucis.length < existing.ucis.length) byPosition.set(key, entry);
}

export function openingForMoves(mainlineUci: string[]): OpeningMatch | null {
  if (mainlineUci.length === 0) return null;
  const pos = startingPosition();
  const keys: string[] = [];
  for (const uci of mainlineUci) {
    const move = parseUci(uci);
    if (!move || !pos.isLegal(move)) break;
    pos.play(move);
    keys.push(keyForPosition(pos));
  }
  for (let i = keys.length - 1; i >= 0; i -= 1) {
    const hit = byPosition.get(keys[i]);
    if (hit) return { eco: hit.eco, name: hit.name };
  }
  return null;
}

export const OPENING_BOOK_SIZE = book.length;

/** All move sequences in the book; used by the unit suite to prove they are legal. */
export const OPENING_LINES: string[][] = book.map(entry => entry.ucis);
