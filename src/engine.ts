import { turnOf } from './fen';

export interface EngineLine {
  multipv: number;
  depth: number;
  scoreType: 'cp' | 'mate';
  /** Raw score from the side to move's perspective. */
  score: number;
  nodes: number | null;
  nps: number | null;
  pv: string[];
}

export interface EngineSnapshot {
  enabled: boolean;
  /** False when the Stockfish worker failed to load or crashed (e.g. blocked WebAssembly). */
  failed: boolean;
  ready: boolean;
  searching: boolean;
  depth: number;
  nps: number | null;
  /** The FEN the current lines belong to. */
  fen: string | null;
  lines: EngineLine[];
}

export type EngineListener = (snapshot: EngineSnapshot) => void;

const ENGINE_URL = `${import.meta.env?.BASE_URL ?? './'}engine/stockfish-19-lite-single.js`;

export class Engine {
  private worker: Worker | null = null;
  private ready = false;
  private listeners = new Set<EngineListener>();
  private lines = new Map<number, EngineLine>();
  private currentFen: string | null = null;
  private startedFen: string | null = null;
  private searching = false;
  private workerError = false;
  private multipv = 3;
  private depthCap = 0;
  enabled = true;
  private lastSnapshot: EngineSnapshot = this.makeSnapshot(0, null, false);

  constructor() {
    try {
      this.worker = new Worker(ENGINE_URL);
      this.worker.onmessage = event => this.handleLine(String(event.data));
      this.worker.onerror = () => {
        this.workerError = true;
        this.ready = false;
        this.searching = false;
        this.emit(0, null, false);
      };
      this.worker.postMessage('uci');
    } catch {
      this.worker = null;
      this.workerError = true;
    }
  }

  onUpdate(listener: EngineListener): () => void {
    this.listeners.add(listener);
    listener(this.lastSnapshot);
    return () => this.listeners.delete(listener);
  }

  setMultiPV(value: number): void {
    this.multipv = Math.min(5, Math.max(1, Math.floor(value)));
    if (this.worker && this.ready) {
      this.worker.postMessage(`setoption name MultiPV value ${this.multipv}`);
    }
    if (this.currentFen) this.analyze(this.currentFen);
  }

  setDepthCap(value: number): void {
    this.depthCap = Math.max(0, Math.floor(value));
    if (this.currentFen) this.analyze(this.currentFen);
  }

  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    if (!enabled) {
      this.stop();
      this.lines.clear();
      this.emit(0, null, false);
      return;
    }
    if (this.currentFen) this.analyze(this.currentFen);
  }

  analyze(fen: string): void {
    this.currentFen = fen;
    if (!this.enabled || !this.worker) {
      this.emit(0, null, false);
      return;
    }
    if (this.searching) {
      this.worker.postMessage('stop');
      return;
    }
    this.startSearch();
  }

  private startSearch(): void {
    if (!this.worker || !this.currentFen) return;
    if (!this.ready) return; // queued: flushed on readyok
    this.lines.clear();
    this.startedFen = this.currentFen;
    this.emit(0, null, false);
    this.worker.postMessage(`position fen ${this.currentFen}`);
    this.worker.postMessage(this.depthCap > 0 ? `go depth ${this.depthCap}` : 'go infinite');
    this.searching = true;
  }

  stop(): void {
    if (this.searching && this.worker) {
      this.worker.postMessage('stop');
    }
    this.searching = false;
  }

  private handleLine(line: string): void {
    if (line === 'uciok') {
      this.worker?.postMessage(`setoption name MultiPV value ${this.multipv}`);
      this.worker?.postMessage('isready');
      return;
    }
    if (line === 'readyok') {
      this.ready = true;
      this.startSearch();
      return;
    }
    if (line.startsWith('bestmove')) {
      this.searching = false;
      if (this.startedFen !== this.currentFen && this.currentFen) {
        this.startSearch();
      }
      return;
    }
    if (!line.startsWith('info ')) return;
    const tokens = line.split(/\s+/);
    let depth = 0;
    let multipv = 1;
    let scoreType: 'cp' | 'mate' | null = null;
    let score = 0;
    let nodes: number | null = null;
    let nps: number | null = null;
    let pvStart = -1;
    for (let i = 1; i < tokens.length; i += 1) {
      const key = tokens[i];
      switch (key) {
        case 'depth':
          depth = Number(tokens[i + 1]) || 0;
          i += 1;
          break;
        case 'multipv':
          multipv = Number(tokens[i + 1]) || 1;
          i += 1;
          break;
        case 'score':
          scoreType = tokens[i + 1] === 'mate' ? 'mate' : 'cp';
          score = Number(tokens[i + 2]) || 0;
          i += 2;
          break;
        case 'nodes':
          nodes = Number(tokens[i + 1]) || null;
          i += 1;
          break;
        case 'nps':
          nps = Number(tokens[i + 1]) || null;
          i += 1;
          break;
        case 'pv':
          pvStart = i + 1;
          i = tokens.length;
          break;
        default:
          break;
      }
    }
    if (!scoreType || pvStart === -1) return;
    const pv = tokens.slice(pvStart);
    this.lines.set(multipv, { multipv, depth, scoreType, score, nodes, nps, pv });
    this.emit(depth, nps, true);
  }

  private makeSnapshot(depth: number, nps: number | null, searching: boolean): EngineSnapshot {
    const lines = [...this.lines.values()].sort((a, b) => a.multipv - b.multipv);
    const bestDepth = lines.length > 0 ? Math.min(...lines.map(l => l.depth)) : depth;
    const bestNps = lines.find(l => l.nps)?.nps ?? nps;
    return { enabled: this.enabled, failed: this.workerError || this.worker === null, ready: this.ready, searching, depth: bestDepth, nps: bestNps, fen: this.startedFen, lines };
  }

  private emit(depth: number, nps: number | null, searching: boolean): void {
    this.lastSnapshot = this.makeSnapshot(depth, nps, searching);
    for (const listener of this.listeners) listener(this.lastSnapshot);
  }
}

export const engine = new Engine();

/** Normalize a raw (side-to-move) engine score to White's perspective. */
export function whitePov(scoreType: 'cp' | 'mate', score: number, fen: string): number {
  const white = turnOf(fen) === 'w';
  if (scoreType === 'mate') {
    const clamped = Math.sign(score) * 10000;
    return white ? clamped : -clamped;
  }
  return white ? score : -score;
}

/** Lichess-style winning chances from a centipawn score (White POV). */
export function winProbability(whiteCp: number): number {
  return 1 / (1 + Math.exp(-0.00368208 * whiteCp));
}

export function formatScore(scoreType: 'cp' | 'mate', score: number): string {
  if (scoreType === 'mate') {
    const sign = score >= 0 ? '+' : '-';
    return `${sign}M${Math.abs(score)}`;
  }
  const pawns = score / 100;
  return (pawns >= 0 ? '+' : '') + pawns.toFixed(2);
}

export function formatWhiteScore(scoreType: 'cp' | 'mate', score: number, fen: string): string {
  const white = turnOf(fen) === 'w';
  if (scoreType === 'mate') {
    const whiteMate = white ? score : -score;
    const sign = whiteMate >= 0 ? '+' : '-';
    return `${sign}M${Math.abs(whiteMate)}`;
  }
  const whiteCp = white ? score : -score;
  const pawns = whiteCp / 100;
  return (pawns >= 0 ? '+' : '') + pawns.toFixed(2);
}

/**
 * One-shot, fixed-depth evaluation of a sequence of FENs in a dedicated worker.
 * Used by the (simplified) game review pass. Returns white-POV centipawns;
 * mate scores are mapped to ±10000. Null for positions that errored out.
 */
export async function analyzePositions(
  fens: string[],
  depth: number,
  onProgress?: (done: number, total: number) => void,
  shouldCancel?: () => boolean,
): Promise<(number | null)[]> {
  return new Promise(resolve => {
    const total = fens.length;
    const results: (number | null)[] = new Array(total).fill(null);
    if (total === 0) {
      resolve(results);
      return;
    }
    let worker: Worker;
    try {
      worker = new Worker(ENGINE_URL);
    } catch {
      resolve(results);
      return;
    }
    let ready = false;
    let current = 0;
    let lastScore: number | null = null;
    const finish = () => {
      try {
        worker.terminate();
      } catch {
        /* already gone */
      }
      resolve(results);
    };
    const sendNext = () => {
      if (current >= total || shouldCancel?.()) {
        finish();
        return;
      }
      lastScore = null;
      worker.postMessage(`position fen ${fens[current]}`);
      worker.postMessage(`go depth ${depth}`);
    };
    worker.onmessage = event => {
      const line = String(event.data as unknown);
      if (!ready) {
        if (line.includes('uciok')) {
          worker.postMessage('setoption name MultiPV value 1');
          worker.postMessage('isready');
        } else if (line.includes('readyok')) {
          ready = true;
          sendNext();
        }
        return;
      }
      const scoreMatch = line.match(/score (cp|mate) (-?\d+)/);
      if (scoreMatch && /\binfo\b/.test(line)) {
        const raw = Number(scoreMatch[2]);
        lastScore = whitePov(scoreMatch[1] as 'cp' | 'mate', raw, fens[current]);
        return;
      }
      if (line.startsWith('bestmove')) {
        results[current] = lastScore;
        current += 1;
        onProgress?.(current, total);
        sendNext();
      }
    };
    worker.onerror = () => finish();
    worker.postMessage('uci');
  });
}
