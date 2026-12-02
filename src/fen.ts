export const STARTING_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

export const PIECE_VALUES: Record<string, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };

const START_COUNTS: Record<string, number> = { p: 8, n: 2, b: 2, r: 2, q: 1, k: 1 };

export function boardPart(fen: string): string {
  return fen.split(/\s+/)[0] ?? '';
}

export function turnOf(fen: string): 'w' | 'b' {
  return fen.split(/\s+/)[1] === 'b' ? 'b' : 'w';
}

export function pieceCount(fen: string): number {
  let count = 0;
  for (const ch of boardPart(fen)) {
    if (/[a-zA-Z]/.test(ch)) count += 1;
  }
  return count;
}

export interface CapturedInfo {
  byWhite: string[]; // black piece chars captured by White
  byBlack: string[]; // white piece chars captured by Black
  diff: number; // material balance from White's perspective
}

export function captures(fen: string): CapturedInfo {
  const counts: Record<string, number> = {};
  for (const ch of boardPart(fen)) {
    if (/[a-zA-Z]/.test(ch)) counts[ch] = (counts[ch] ?? 0) + 1;
  }
  const byWhite: string[] = [];
  const byBlack: string[] = [];
  for (const role of ['p', 'n', 'b', 'r', 'q']) {
    const blackMissing = START_COUNTS[role] - (counts[role] ?? 0);
    const whiteMissing = START_COUNTS[role] - (counts[role.toUpperCase()] ?? 0);
    for (let i = 0; i < blackMissing; i += 1) byWhite.push(role);
    for (let i = 0; i < whiteMissing; i += 1) byBlack.push(role);
  }
  const order = (a: string, b: string) => PIECE_VALUES[a] - PIECE_VALUES[b];
  byWhite.sort(order);
  byBlack.sort(order);
  let diff = 0;
  for (const [role, value] of Object.entries(PIECE_VALUES)) {
    diff += value * ((counts[role.toUpperCase()] ?? 0) - (counts[role] ?? 0));
  }
  return { byWhite, byBlack, diff };
}

export function pieceSpriteChar(ch: string): { role: string; color: string } {
  const color = ch === ch.toUpperCase() ? 'white' : 'black';
  const lower = ch.toLowerCase();
  const roles: Record<string, string> = {
    p: 'pawn',
    n: 'knight',
    b: 'bishop',
    r: 'rook',
    q: 'queen',
    k: 'king',
  };
  return { role: roles[lower] ?? 'pawn', color };
}
