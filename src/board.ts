import { Chessground } from '@lichess-org/chessground';
import type { Chess } from 'chessops';
import { chessgroundDests } from 'chessops/compat';

export type Key = string;
export interface BoardShape {
  orig: Key;
  dest?: Key;
  brush: string;
}

export interface BoardSync {
  fen: string;
  orientation: 'white' | 'black';
  coordinates: boolean;
  lastMove: [Key, Key] | null;
  check: boolean;
  position?: Chess;
  editorMode: boolean;
  shapes: BoardShape[];
}

export interface BoardCallbacks {
  onUserMove: (orig: Key, dest: Key) => void;
  onSquareClick: (square: Key) => void;
}

const reducedMotion = () =>
  typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

export class BoardView {
  private ground: ReturnType<typeof Chessground>;
  private callbacks: BoardCallbacks;

  constructor(el: HTMLElement, fen: string, orientation: 'white' | 'black', callbacks: BoardCallbacks) {
    this.callbacks = callbacks;
    this.ground = Chessground(el, {
      fen,
      orientation,
      turnColor: 'white',
      coordinates: true,
      viewOnly: false,
      highlight: { lastMove: true, check: true },
      animation: { enabled: !reducedMotion(), duration: 180 },
      movable: {
        color: 'both',
        // chessground defaults movable.free to true, which lets the user move
        // any piece anywhere; dests alone do not restrict that without free:false.
        free: false,
        dests: new Map(),
        events: {
          after: (orig, dest) => this.callbacks.onUserMove(orig, dest),
        },
      },
      premovable: { enabled: false },
      draggable: { enabled: true },
      selectable: { enabled: true },
      drawable: {
        enabled: true,
        visible: true,
        eraseOnMovablePieceClick: true,
        brushes: {
          green: { key: 'green', color: '#6fa052', opacity: 0.75, lineWidth: 9 },
          red: { key: 'red', color: '#b0503c', opacity: 0.75, lineWidth: 9 },
          blue: { key: 'blue', color: '#4a6fa5', opacity: 0.75, lineWidth: 9 },
          yellow: { key: 'yellow', color: '#c8b04a', opacity: 0.75, lineWidth: 9 },
          bestmove: { key: 'bestmove', color: '#81b64c', opacity: 0.95, lineWidth: 11 },
        },
      },
      events: {
        select: key => this.callbacks.onSquareClick(key),
      },
    });
  }

  sync(state: BoardSync): void {
    const config: Record<string, unknown> = {
      fen: state.fen,
      orientation: state.orientation,
      coordinates: state.coordinates,
      turnColor: state.fen.split(/\s+/)[1] === 'b' ? 'black' : 'white',
      check: state.check ? (state.fen.split(/\s+/)[1] === 'b' ? 'black' : 'white') : undefined,
      lastMove: state.lastMove ?? undefined,
      animation: { enabled: !reducedMotion(), duration: 180 },
    };
    if (state.editorMode) {
      config.movable = {
        color: 'both',
        free: true,
        dests: new Map(),
        showDests: false,
        events: { after: () => undefined },
      };
      config.premovable = { enabled: false };
      config.draggable = { enabled: false };
      config.drawable = { enabled: false, visible: false, autoShapes: [] };
    } else {
      config.movable = {
        color: 'both',
        free: false,
        dests: state.position ? chessgroundDests(state.position) : new Map(),
        showDests: true,
        events: { after: (orig: Key, dest: Key) => this.callbacks.onUserMove(orig, dest) },
      };
      config.premovable = { enabled: false };
      config.draggable = { enabled: true };
      config.drawable = { enabled: true, visible: true, autoShapes: state.shapes };
    }
    this.ground.set(config as unknown as import('@lichess-org/chessground/config').Config);
  }

  setOrientation(orientation: 'white' | 'black'): void {
    this.ground.set({ orientation });
  }

  getFen(): string {
    return this.ground.getFen();
  }

  destroy(): void {
    this.ground.destroy();
  }
}
