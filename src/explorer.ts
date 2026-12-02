export interface ExplorerMove {
  uci: string;
  san: string;
  white: number;
  draws: number;
  black: number;
  total: number;
}

export interface ExplorerData {
  opening: { eco: string; name: string } | null;
  moves: ExplorerMove[];
  totalGames: number;
}

export type ExplorerSource = 'masters' | 'lichess' | 'player';

export interface LichessFilters {
  ratings: number[];
  speeds: string[];
}

export interface PlayerQuery {
  name: string;
  color: 'white' | 'black' | 'both';
}

const EXPLORER_BASE = 'https://explorer.lichess.ovh';

const cache = new Map<string, ExplorerData>();

function cacheKey(source: ExplorerSource, fen: string, extra: string): string {
  return `${source}|${fen}|${extra}`;
}

function fromCache(key: string): ExplorerData | undefined {
  return cache.get(key);
}

function store(key: string, data: ExplorerData): ExplorerData {
  if (cache.size > 150) {
    const first = cache.keys().next().value;
    if (first !== undefined) cache.delete(first);
  }
  cache.set(key, data);
  return data;
}

interface RawExplorerResponse {
  opening?: { eco: string; name: string } | null;
  moves?: Array<{ uci: string; san: string; white: number; draws: number; black: number; games: number }>;
}

function toData(raw: RawExplorerResponse): ExplorerData {
  const moves = (raw.moves ?? []).map(move => ({
    uci: move.uci,
    san: move.san,
    white: move.white,
    draws: move.draws,
    black: move.black,
    total: move.games,
  }));
  // The explorer reports "games" per move; totals are the sum of move counts,
  // which is what the UI shows next to the filter chips.
  const totalGames = moves.reduce((sum, move) => sum + move.total, 0);
  return { opening: raw.opening ?? null, moves, totalGames };
}

function mergePlayer(white: ExplorerData, black: ExplorerData): ExplorerData {
  const byUci = new Map<string, ExplorerMove>();
  for (const move of [...white.moves, ...black.moves]) {
    const prev = byUci.get(move.uci);
    if (prev) {
      prev.white += move.white;
      prev.draws += move.draws;
      prev.black += move.black;
      prev.total += move.total;
    } else {
      byUci.set(move.uci, { ...move });
    }
  }
  const moves = [...byUci.values()].sort((a, b) => b.total - a.total);
  return {
    opening: white.opening ?? black.opening,
    moves,
    totalGames: moves.reduce((sum, move) => sum + move.total, 0),
  };
}

async function fetchJson(url: string, signal: AbortSignal): Promise<RawExplorerResponse> {
  const response = await fetch(url, { signal, headers: { accept: 'application/json' } });
  if (!response.ok) {
    throw new Error(`Explorer request failed with HTTP ${response.status}`);
  }
  return (await response.json()) as RawExplorerResponse;
}

export async function queryExplorer(
  source: ExplorerSource,
  fen: string,
  lichess: LichessFilters,
  player: PlayerQuery,
  signal: AbortSignal,
): Promise<ExplorerData> {
  if (source === 'masters') {
    const key = cacheKey('masters', fen, '');
    const hit = fromCache(key);
    if (hit) return hit;
    const url = `${EXPLORER_BASE}/masters?fen=${encodeURIComponent(fen)}&moves=12&topGames=0&recentGames=0`;
    return store(key, toData(await fetchJson(url, signal)));
  }
  if (source === 'lichess') {
    const ratings = [...lichess.ratings].sort((a, b) => a - b).join(',');
    const speeds = [...lichess.speeds].join(',');
    const key = cacheKey('lichess', fen, `${ratings}|${speeds}`);
    const hit = fromCache(key);
    if (hit) return hit;
    const params = new URLSearchParams({ fen, moves: '12', topGames: '0', recentGames: '0' });
    if (ratings) params.set('ratings', ratings);
    if (speeds) params.set('speeds', speeds);
    const url = `${EXPLORER_BASE}/lichess?${params.toString()}`;
    return store(key, toData(await fetchJson(url, signal)));
  }
  const name = player.name.trim();
  if (!name) throw new Error('Enter a Lichess username to query the player explorer.');
  if (player.color !== 'both') {
    const key = cacheKey('player', fen, `${name.toLowerCase()}|${player.color}`);
    const hit = fromCache(key);
    if (hit) return hit;
    const params = new URLSearchParams({
      fen,
      player: name,
      color: player.color,
      moves: '12',
      topGames: '0',
      recentGames: '0',
    });
    const url = `${EXPLORER_BASE}/player?${params.toString()}`;
    return store(key, toData(await fetchJson(url, signal)));
  }
  const key = cacheKey('player', fen, `${name.toLowerCase()}|both`);
  const hit = fromCache(key);
  if (hit) return hit;
  const base = new URLSearchParams({ fen, player: name, moves: '12', topGames: '0', recentGames: '0' });
  const whiteUrl = `${EXPLORER_BASE}/player?${new URLSearchParams({ ...Object.fromEntries(base), color: 'white' }).toString()}`;
  const blackUrl = `${EXPLORER_BASE}/player?${new URLSearchParams({ ...Object.fromEntries(base), color: 'black' }).toString()}`;
  const [whiteRaw, blackRaw] = await Promise.all([fetchJson(whiteUrl, signal), fetchJson(blackUrl, signal)]);
  return store(key, mergePlayer(toData(whiteRaw), toData(blackRaw)));
}
