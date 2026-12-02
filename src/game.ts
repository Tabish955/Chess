import { Chess, parseUci, makeUci } from 'chessops';
import { parseFen, makeFen } from 'chessops/fen';
import { parseSan, makeSan } from 'chessops/san';
import { parsePgn } from 'chessops/pgn';
import type { Node as PgnNode, PgnNodeData } from 'chessops/pgn';
import { STARTING_FEN } from './fen';

export interface TreeNode {
  id: number;
  san: string;
  uci: string;
  fen: string;
  nags: number[];
  comment: string;
  parent: TreeNode | null;
  children: TreeNode[];
  depth: number;
}

let nextId = 1;

function emptyNode(parent: TreeNode | null, depth: number, fen: string): TreeNode {
  return { id: nextId++, san: '', uci: '', fen, nags: [], comment: '', parent, children: [], depth };
}

function positionOf(fen: string): Chess {
  const setup = parseFen(fen);
  if (setup.isErr) throw new Error(`Invalid FEN: ${fenError(setup.error)}`);
  const pos = Chess.fromSetup(setup.value);
  if (pos.isErr) throw new Error(`Invalid position: ${fenError(pos.error)}`);
  return pos.value;
}

function fenError(error: unknown): string {
  if (error instanceof Error) return error.message;
  return String(error ?? 'unknown');
}

export type LoadResult = { ok: true } | { ok: false; error: string };

export type GameResult = '1-0' | '0-1' | '½-½' | '*';

export class GameTree extends EventTarget {
  rootFen: string = STARTING_FEN;
  headers: Map<string, string> = new Map();
  root: TreeNode = emptyNode(null, 0, STARTING_FEN);
  active: TreeNode = this.root;
  private evalCache = new Map<string, number>();

  constructor() {
    super();
  }

  onChange(cb: () => void): () => void {
    this.addEventListener('change', cb);
    return () => this.removeEventListener('change', cb);
  }

  emitChange(): void {
    this.dispatchEvent(new Event('change'));
  }

  position(): Chess {
    return positionOf(this.active.fen);
  }

  activeNode(): TreeNode {
    return this.active;
  }

  rootPosition(): Chess {
    return positionOf(this.rootFen);
  }

  reset(headers?: Map<string, string>, startFen?: string): void {
    nextId = 1;
    this.rootFen = startFen ?? STARTING_FEN;
    this.headers = headers ?? new Map();
    this.root = emptyNode(null, 0, this.rootFen);
    this.active = this.root;
    this.emitChange();
  }

  loadPgn(text: string): LoadResult {
    const games = parsePgn(text);
    if (games.length === 0) {
      return { ok: false, error: 'No game found in the PGN text.' };
    }
    const gameData = games[0];
    try {
      const fenHeader = gameData.headers.get('FEN');
      const startFen = fenHeader ?? STARTING_FEN;
      const startPos = positionOf(startFen); // validates before we commit
      void startPos;
      nextId = 1;
      const root = emptyNode(null, 0, startFen);
      if (gameData.moves) {
        this.walkPgn(gameData.moves, root, startFen);
      }
      this.rootFen = startFen;
      this.headers = new Map(gameData.headers ?? []);
      this.root = root;
      this.active = root;
      this.emitChange();
      return { ok: true };
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      return { ok: false, error: message };
    }
  }

  private walkPgn(pgnNode: PgnNode<PgnNodeData>, parent: TreeNode, parentFen: string): void {
    for (const child of pgnNode.children) {
      const childPos = positionOf(parentFen);
      const data = child.data;
      const move = parseSan(childPos, data.san);
      if (!move) {
        throw new Error(`Could not parse "${data.san}", it is not a legal move in that position.`);
      }
      const san = makeSan(childPos, move);
      const uci = makeUci(move);
      childPos.play(move);
      const node = emptyNode(parent, parent.depth + 1, makeFen(childPos.toSetup()));
      node.san = san;
      node.uci = uci;
      node.nags = [...(data.nags ?? [])];
      node.comment = (data.comments ?? []).join(' ').trim();
      parent.children.push(node);
      this.walkPgn(child, node, node.fen);
    }
  }

  exportPgn(): string {
    const result = this.result();
    const headers = this.exportHeaders(result);
    const out: string[] = [];
    for (const [key, value] of headers) {
      out.push(`[${key} "${escapeHeader(value)}"]`);
    }
    out.push('');
    const tokens: string[] = [];
    if (this.root.children.length > 0) {
      this.pgnSeq(this.root.children, 0, tokens, false);
    }
    tokens.push(result);
    // wrap movetext at ~80 columns without splitting tokens
    let line = '';
    for (const token of tokens) {
      if (line.length + token.length + 1 > 84) {
        out.push(line.trimEnd());
        line = '';
      }
      line += token + ' ';
    }
    out.push(line.trimEnd());
    return out.join('\n') + '\n';
  }

  private exportHeaders(result: GameResult): Array<[string, string]> {
    const today = new Date();
    const iso = `${today.getUTCFullYear()}.${String(today.getUTCMonth() + 1).padStart(2, '0')}.${String(today.getUTCDate()).padStart(2, '0')}`;
    const defaults: Record<string, string> = {
      Event: 'Fianchetto analysis',
      Site: 'Fianchetto',
      Date: iso,
      Round: '?',
      White: '?',
      Black: '?',
      Result: result,
    };
    const merged = new Map<string, string>(Object.entries(defaults));
    for (const [key, value] of this.headers) {
      // Result is re-derived for the current tree; keep other imported tags.
      if (key === 'Result') continue;
      merged.set(key, value);
    }
    const roster = ['Event', 'Site', 'Date', 'Round', 'White', 'Black', 'Result'];
    const ordered: Array<[string, string]> = [];
    for (const key of roster) ordered.push([key, merged.get(key) ?? '?']);
    for (const [key, value] of merged) {
      if (!roster.includes(key)) ordered.push([key, value]);
    }
    return ordered;
  }

  private pgnSeq(siblings: TreeNode[], ply: number, out: string[], isVariation: boolean): void {
    const node = siblings[0];
    if (!node) return;
    const moveNo = Math.floor(ply / 2) + 1;
    const whiteMove = ply % 2 === 0;
    const prevToken = out[out.length - 1] ?? '';
    if (whiteMove || (isVariation && out.length === 0) || prevToken.endsWith('}') || prevToken.endsWith(')')) {
      out.push(`${moveNo}${whiteMove ? '.' : '...'}`);
    }
    out.push(node.san + (node.nags.length ? ' ' + node.nags.map(nag => `$${nag}`).join(' ') : ''));
    if (node.comment) out.push(`{${sanitizeComment(node.comment)}}`);
    for (let i = 1; i < siblings.length; i += 1) {
      const inner: string[] = [];
      this.pgnSeq([siblings[i]], ply, inner, true);
      out.push('(' + inner.join(' ') + ')');
    }
    if (node.children.length > 0) {
      this.pgnSeq(node.children, ply + 1, out, false);
    }
  }

  mainline(): TreeNode[] {
    const line: TreeNode[] = [];
    let node = this.root.children[0];
    while (node) {
      line.push(node);
      node = node.children[0];
    }
    return line;
  }

  result(): GameResult {
    const header = this.headers.get('Result');
    const terminal = this.terminalResult();
    if (terminal !== '*') return terminal;
    if (header === '1-0' || header === '0-1' || header === '½-½') return header;
    return '*';
  }

  terminalResult(): GameResult {
    const pos = this.position();
    if (pos.isCheckmate()) return pos.turn === 'white' ? '0-1' : '1-0';
    if (pos.isStalemate() || pos.isInsufficientMaterial()) return '½-½';
    return '*';
  }

  isTerminal(): boolean {
    return this.terminalResult() !== '*';
  }

  goTo(node: TreeNode): void {
    this.active = node;
    this.emitChange();
  }

  goStart(): void {
    this.goTo(this.root);
  }

  goEnd(): void {
    let node = this.active;
    while (node.children.length > 0) node = node.children[0];
    this.goTo(node);
  }

  goBack(): void {
    this.goTo(this.active.parent ?? this.root);
  }

  goForward(): void {
    if (this.active.children.length > 0) this.goTo(this.active.children[0]);
  }

  canGoBack(): boolean {
    return this.active.parent !== null;
  }

  canGoForward(): boolean {
    return this.active.children.length > 0;
  }

  playUci(uci: string): TreeNode | null {
    const pos = this.position();
    const move = parseUci(uci);
    if (!move) return null;
    if (!pos.isLegal(move)) return null;
    const existing = this.active.children.find(child => child.uci === makeUci(move));
    if (existing) {
      this.goTo(existing);
      return existing;
    }
    const san = makeSan(pos, move);
    pos.play(move);
    const node = emptyNode(this.active, this.active.depth + 1, makeFen(pos.toSetup()));
    node.san = san;
    node.uci = makeUci(move);
    this.active.children.push(node);
    this.active = node;
    this.emitChange();
    return node;
  }

  sanFor(uci: string): string | null {
    const pos = this.position();
    const move = parseUci(uci);
    if (!move || !pos.isLegal(move)) return null;
    return makeSan(pos, move);
  }

  pathTo(node: TreeNode): TreeNode[] {
    const path: TreeNode[] = [];
    let cur: TreeNode | null = node;
    while (cur && cur.parent) {
      path.unshift(cur);
      cur = cur.parent;
    }
    return path;
  }

  setComment(comment: string): void {
    if (this.active === this.root) return;
    this.active.comment = comment.trim();
    this.emitChange();
  }

  noteEval(fen: string, whiteCp: number): void {
    if (this.evalCache.size > 500) {
      const first = this.evalCache.keys().next().value;
      if (first !== undefined) this.evalCache.delete(first);
    }
    this.evalCache.set(fen, whiteCp);
  }

  evalFor(fen: string): number | undefined {
    return this.evalCache.get(fen);
  }

  nodeCount(): number {
    let count = 0;
    const walk = (node: TreeNode) => {
      for (const child of node.children) {
        count += 1;
        walk(child);
      }
    };
    walk(this.root);
    return count;
  }
}

function escapeHeader(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
}

function sanitizeComment(comment: string): string {
  return comment.replace(/[{}]/g, ' ').replace(/\s+/g, ' ').trim();
}

export const game = new GameTree();
