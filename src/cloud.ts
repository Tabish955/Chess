/**
 * Lichess Cloud Evaluation client.
 *
 *   GET https://lichess.org/api/cloud-eval?fen=<FEN>&multiPv=<n>
 *
 * Returns precomputed deep evals for popular positions, usually in well under
 * a second. Unknown positions get a 404, and the local Stockfish worker is the
 * source of truth in that case; this module never blocks or replaces it.
 * Results and negative results (404s) are cached by FEN so scrubbing through a
 * game does not hammer the API.
 */

export interface CloudLine {
  multipv: number;
  depth: number;
  scoreType: 'cp' | 'mate';
  /** Raw score from the side to move's perspective (Lichess convention). */
  score: number;
  pv: string[];
}

export interface CloudResult {
  fenKey: string;
  depth: number;
  lines: CloudLine[];
}

const ENDPOINT = 'https://lichess.org/api/cloud-eval';
const MAX_CACHE = 300;

const cache = new Map<string, CloudResult | null>();
const inflight = new Map<string, Promise<CloudResult | null>>();

export function fenKey(fen: string): string {
  return fen.split(' ').slice(0, 4).join(' ');
}

function cacheSet(key: string, value: CloudResult | null): void {
  if (cache.size >= MAX_CACHE) {
    const oldest = cache.keys().next().value;
    if (oldest !== undefined) cache.delete(oldest);
  }
  cache.set(key, value);
}

export function cachedCloudEval(fen: string): CloudResult | null | undefined {
  return cache.get(fenKey(fen));
}

export async function fetchCloudEval(
  fen: string,
  multipv: number,
  signal?: AbortSignal,
  timeoutMs = 1500,
): Promise<CloudResult | null> {
  const key = fenKey(fen);
  const hit = cache.get(key);
  if (hit !== undefined) return hit;
  const existing = inflight.get(key);
  if (existing) return existing;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const onAbort = () => controller.abort();
  signal?.addEventListener('abort', onAbort, { once: true });

  const promise = (async (): Promise<CloudResult | null> => {
    try {
      const url = `${ENDPOINT}?fen=${encodeURIComponent(fen)}&multiPv=${multipv}`;
      const response = await fetch(url, { signal: controller.signal });
      if (!response.ok) {
        if (response.status === 404) cacheSet(key, null); // position simply not in the DB
        return null; // rate limit / server error: try again next time
      }
      const data = (await response.json()) as {
        depth?: number;
        pvs?: Array<{ moves?: string; cp?: number; mate?: number }>;
      };
      const raw = Array.isArray(data.pvs) ? data.pvs : [];
      const depth = typeof data.depth === 'number' ? data.depth : 0;
      const lines: CloudLine[] = [];
      for (let i = 0; i < raw.length && i < multipv; i += 1) {
        const pv = raw[i];
        const moves = typeof pv.moves === 'string' ? pv.moves.trim().split(/\s+/).filter(Boolean) : [];
        if (pv.mate !== undefined) {
          lines.push({ multipv: i + 1, depth, scoreType: 'mate', score: pv.mate, pv: moves });
        } else {
          lines.push({ multipv: i + 1, depth, scoreType: 'cp', score: pv.cp ?? 0, pv: moves });
        }
      }
      if (lines.length === 0) {
        cacheSet(key, null);
        return null;
      }
      const result: CloudResult = { fenKey: key, depth, lines };
      cacheSet(key, result);
      return result;
    } catch {
      return null; // offline, aborted or timed out; do not poison the cache
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener('abort', onAbort);
      inflight.delete(key);
    }
  })();

  inflight.set(key, promise);
  return promise;
}
