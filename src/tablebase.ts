import { pieceCount } from './fen';

export interface TablebaseMove {
  uci: string;
  san: string;
  /** Category from the side to move's perspective. */
  category: string;
  dtz: number;
  wdl: number;
}

export interface TablebaseData {
  /** Category from the side to move's perspective. */
  category: string;
  dtz: number | null;
  moves: TablebaseMove[];
}

const TABLEBASE_BASE = 'https://tablebase.lichess.ovh/standard';
const cache = new Map<string, TablebaseData>();

export function tablebaseEligible(fen: string): boolean {
  return pieceCount(fen) <= 7;
}

interface RawTablebaseResponse {
  category: string;
  dtz?: number;
  moves?: Array<{ uci: string; san: string; category: string; dtz: number; wdl: number }>;
}

export async function queryTablebase(fen: string, signal: AbortSignal): Promise<TablebaseData> {
  const hit = cache.get(fen);
  if (hit) return hit;
  const response = await fetch(`${TABLEBASE_BASE}?fen=${encodeURIComponent(fen)}`, {
    signal,
    headers: { accept: 'application/json' },
  });
  if (!response.ok) {
    throw new Error(`Tablebase request failed with HTTP ${response.status}`);
  }
  const raw = (await response.json()) as RawTablebaseResponse;
  const data: TablebaseData = {
    category: raw.category,
    dtz: typeof raw.dtz === 'number' ? raw.dtz : null,
    moves: (raw.moves ?? []).slice(0, 4).map(move => ({
      uci: move.uci,
      san: move.san,
      category: move.category,
      dtz: move.dtz,
      wdl: move.wdl,
    })),
  };
  if (cache.size > 200) {
    const first = cache.keys().next().value;
    if (first !== undefined) cache.delete(first);
  }
  cache.set(fen, data);
  return data;
}

/** Human verdict for the side to move, from a tablebase category. */
export function verdictText(category: string): { label: string; tone: 'win' | 'draw' | 'loss' } {
  switch (category) {
    case 'win':
    case 'maybe_win':
      return { label: 'Winning', tone: 'win' };
    case 'blessed_loss':
    case 'draw':
    case 'cursed_win':
      return { label: 'Draw', tone: 'draw' };
    case 'loss':
    default:
      return { label: 'Losing', tone: 'loss' };
  }
}
