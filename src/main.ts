import './style.css';
import { game } from './game';
import { BoardView } from './board';
import type { Key } from './board';
import { analyzePositions, engine, whitePov, winProbability, formatWhiteScore } from './engine';
import type { CloudResult } from './cloud';
import { cachedCloudEval, fetchCloudEval, fenKey } from './cloud';
import { openingForMoves } from './openings';
import { initBroadcasts } from './broadcast';
import { uciLineToSan } from './pv';
import type { EngineLine, EngineSnapshot } from './engine';
import { queryExplorer } from './explorer';
import type { ExplorerSource, ExplorerData } from './explorer';
import { queryTablebase, tablebaseEligible, verdictText } from './tablebase';
import { sounds, readSetting, writeSetting } from './sound';
import type { SoundKind } from './sound';
import { captures, STARTING_FEN, turnOf } from './fen';
import { renderMoveList } from './movelist';
import type { MoveReview } from './movelist';
import { EvalGraph } from './graph';
import { showToast, openModal, buildModalBody, copyText } from './modal';
import { pieceSprite } from './sprite';
import { Chess, parseSquare, parseUci, makeUci } from 'chessops';
import { parseFen } from 'chessops/fen';
import { parseSan } from 'chessops/san';

const $ = <T extends HTMLElement>(selector: string): T => {
  const el = document.querySelector<T>(selector);
  if (!el) throw new Error(`Missing element: ${selector}`);
  return el;
};

type Theme = 'dark' | 'light';

const ROLE_TO_CHAR: Record<string, string> = { pawn: 'p', knight: 'n', bishop: 'b', rook: 'r', queen: 'q', king: 'k' };
const CHAR_TO_ROLE: Record<string, string> = Object.fromEntries(Object.entries(ROLE_TO_CHAR).map(([r, c]) => [c, r]));

function initTheme(): void {
  applyTheme(readSetting<Theme>('fianchetto:theme', 'dark'));
  $('#theme-dark').addEventListener('click', () => applyTheme('dark', true));
  $('#theme-light').addEventListener('click', () => applyTheme('light', true));
}

function applyTheme(theme: Theme, persist = false): void {
  document.documentElement.dataset.theme = theme;
  if (persist) writeSetting('fianchetto:theme', theme);
  ($('#theme-dark') as HTMLButtonElement).setAttribute('aria-pressed', String(theme === 'dark'));
  ($('#theme-light') as HTMLButtonElement).setAttribute('aria-pressed', String(theme === 'light'));
}

const settings = {
  coordinates: readSetting('fianchetto:coordinates', true),
  bestArrow: readSetting('fianchetto:best-arrow', true),
  multipv: readSetting('fianchetto:multipv', 3),
  depthCap: readSetting('fianchetto:depth-cap', 0),
  orientation: readSetting<'white' | 'black'>('fianchetto:orientation', 'white'),
  blindfold: readSetting('fianchetto:blindfold', false),
  cloudEval: readSetting('fianchetto:cloud-eval', true),
};

let orientation = settings.orientation;
let editorMode = false;
let editorTool: { type: 'piece'; role: string; color: string } | { type: 'erase' } | null = null;
let pickedSquare: string | null = null;
let editorPieces = new Map<string, { role: string; color: string }>();
let bestArrowKey = '';
let lastEngineSnapshot: EngineSnapshot | null = null;
let lastPvSignature = '';
let reviewMap: Map<number, MoveReview> | null = null;
let reviewSignature = '';
let reviewRunId = 0;
let reviewCancel = false;
let reviewRunning = false;
let cloudLines: { fenKey: string; depth: number; lines: EngineLine[] } | null = null;
let cloudRequestedKey = '';
let engineTerminal: string | null = null;
let lastViewedFen = '';
let bestMoveSan = '';

// ---------- position helpers ----------

function positionFor(fen: string): Chess {
  const setup = parseFen(fen);
  if (setup.isErr) throw new Error('Invalid FEN');
  const pos = Chess.fromSetup(setup.value);
  if (pos.isErr) throw new Error('Invalid position');
  return pos.value;
}

/** Position for the side to move, or null while the editor holds an unfinished board. */
function tryPositionFor(fen: string): Chess | null {
  try {
    return positionFor(fen);
  } catch {
    return null;
  }
}

function currentFen(): string {
  return editorMode ? buildEditorFen() : game.activeNode().fen;
}

function gamePosition(): Chess {
  return game.position();
}

// ---------- board ----------

const board = new BoardView($('#board'), STARTING_FEN, orientation, {
  onUserMove: handleUserMove,
  onSquareClick: handleEditorClick,
});

const graph = new EvalGraph($('#eval-graph') as unknown as HTMLCanvasElement);
graph.setSeekHandler(ply => {
  if (editorMode) return;
  const mainline = game.mainline();
  if (ply <= 0) {
    game.goStart();
    return;
  }
  const node = mainline[ply - 1];
  if (node) game.goTo(node);
});

function handleUserMove(orig: Key, dest: Key): void {
  if (editorMode) return;
  const pos = gamePosition();
  const square = parseSquare(orig);
  const piece = square !== undefined ? pos.board.get(square) : undefined;
  const toRank = dest[1];
  const isPromotion =
    piece?.role === 'pawn' &&
    ((piece.color === 'white' && toRank === '8') || (piece.color === 'black' && toRank === '1'));
  if (isPromotion) {
    offerPromotion(orig, dest);
    return;
  }
  commitMove(orig + dest);
}

function offerPromotion(orig: Key, dest: Key): void {
  const overlay = $('#promotion');
  overlay.innerHTML = '';
  const color = gamePosition().turn === 'white' ? 'white' : 'black';
  const cleanup = () => {
    overlay.hidden = true;
    document.removeEventListener('keydown', onKey, true);
  };
  const onKey = (event: KeyboardEvent) => {
    if (event.key === 'Escape') {
      event.stopPropagation();
      cleanup();
      updateAll();
    }
  };
  for (const role of ['queen', 'rook', 'bishop', 'knight']) {
    const button = document.createElement('button');
    button.type = 'button';
    button.setAttribute('aria-label', `Promote to ${role}`);
    button.appendChild(pieceSprite(role, color, 40));
    button.addEventListener('click', () => {
      cleanup();
      commitMove(orig + dest + role[0]);
    });
    overlay.appendChild(button);
  }
  const file = dest.charCodeAt(0) - 97;
  const rank = Number(dest[1]) - 1;
  const col = orientation === 'white' ? file : 7 - file;
  const row = orientation === 'white' ? 7 - rank : rank;
  if (col >= 4) {
    overlay.style.left = `${(col + 1) * 12.5}%`;
    overlay.style.transform = 'translateX(-100%)';
  } else {
    overlay.style.left = `${col * 12.5}%`;
    overlay.style.transform = 'none';
  }
  overlay.style.top = `${row * 12.5}%`;
  overlay.hidden = false;
  document.addEventListener('keydown', onKey, true);
}

function commitMove(uci: string): void {
  const before = game.activeNode();
  const sanHint = game.sanFor(uci);
  const node = game.playUci(uci);
  if (!node || node === before) {
    // chessground already animated the piece on screen; snap the board back to
    // the real game position so an illegal move is never shown as made.
    updateAll();
    return;
  }
  const san = sanHint ?? node.san;
  let kind: SoundKind = 'move';
  if (game.isTerminal()) kind = 'end';
  else if (gamePosition().isCheck()) kind = 'check';
  else if (san.includes('O-O') || san.includes('0-0')) kind = 'castle';
  else if (san.includes('=')) kind = 'promote';
  else if (san.includes('x')) kind = 'capture';
  sounds.play(kind);
}

function handleEditorClick(square: Key): void {
  if (!editorMode) return;
  if (editorTool?.type === 'piece') {
    editorPieces.set(square, { role: editorTool.role, color: editorTool.color });
    pickedSquare = null;
    syncEditorPosition();
    return;
  }
  if (editorTool?.type === 'erase') {
    if (editorPieces.delete(square)) syncEditorPosition();
    return;
  }
  if (pickedSquare && pickedSquare !== square) {
    const moving = editorPieces.get(pickedSquare);
    if (moving) {
      editorPieces.set(square, moving);
      editorPieces.delete(pickedSquare);
      pickedSquare = null;
      syncEditorPosition();
      return;
    }
  }
  pickedSquare = pickedSquare === square || !editorPieces.has(square) ? null : square;
  syncEditorPosition();
}

// ---------- renderers ----------

function currentBestShapes(): { orig: Key; dest: Key; brush: string }[] {
  if (editorMode || !settings.bestArrow || settings.blindfold || engineTerminal) return [];
  if (!lastEngineSnapshot?.fen) return [];
  // Never draw the arrow on a position the engine has not evaluated yet.
  if (fenKey(lastEngineSnapshot.fen) !== fenKey(currentFen())) return [];
  const move = displayLines(lastEngineSnapshot).lines[0]?.pv[0];
  if (!move || move.length < 4) return [];
  return [{ orig: move.slice(0, 2), dest: move.slice(2, 4), brush: 'bestmove' }];
}

function updateAll(): void {
  const fen = currentFen();
  if (fen !== lastViewedFen) {
    lastViewedFen = fen;
    cloudLines = null;
    cloudRequestedKey = '';
    bestArrowKey = '';
    lastPvSignature = '';
  }
  const pos = tryPositionFor(fen);
  const active = game.activeNode();
  const lastMove: [Key, Key] | null = active.parent ? [active.uci.slice(0, 2), active.uci.slice(2, 4)] : null;

  engineTerminal = editorMode || !pos
    ? null
    : pos.isCheckmate()
      ? pos.turn === 'white'
        ? 'Checkmate. Black wins the game.'
        : 'Checkmate. White wins the game.'
      : pos.isStalemate()
        ? 'Stalemate. The game is drawn.'
        : pos.isInsufficientMaterial()
          ? 'Draw. Neither side can checkmate.'
          : null;

  ($('#board') as HTMLElement).classList.toggle('blindfold', settings.blindfold);
  document.body.classList.toggle('blindfold-on', settings.blindfold);

  board.sync({
    fen,
    orientation,
    coordinates: settings.coordinates,
    lastMove: editorMode ? null : lastMove,
    check: pos?.isCheck() ?? false,
    position: pos ?? gamePosition(),
    editorMode,
    shapes: currentBestShapes(),
  });

  maybeClearStaleReview();

  renderCaptured(fen);
  renderNav();
  renderResultBadge();
  const reviewButton = $('#review-game') as HTMLButtonElement;
  if (!reviewRunning) reviewButton.disabled = editorMode || game.mainline().length === 0;
  renderMoveList($('#movelist'), active, node => {
    if (!editorMode && game.activeNode() !== node) game.goTo(node);
  }, reviewMap ?? undefined);
  // The opening follows the active branch up to the current position, like a book.
  renderOpening(editorMode ? [] : game.pathTo(game.activeNode()).map(n => n.uci));
  renderGraph();
  scheduleExplorerRefresh();
  scheduleTablebaseRefresh();
  if (engineTerminal) {
    engine.stop();
    renderEngineTerminal();
  } else if (pos) {
    engine.analyze(fen);
  }
  maybeRefreshCloud(engineTerminal ? null : fen);
}

function terminalEvalBar(): void {
  const fill = $('#evalbar-fill') as HTMLDivElement;
  const scoreEl = $('#evalbar-score') as HTMLSpanElement;
  if (!engineTerminal) return;
  if (engineTerminal.startsWith('Checkmate')) {
    const whiteWins = engineTerminal.includes('White');
    fill.style.height = whiteWins ? '100%' : '0%';
    scoreEl.textContent = whiteWins ? '1-0' : '0-1';
  } else {
    fill.style.height = '50%';
    scoreEl.textContent = '½-½';
  }
}

function renderOpening(mainlineUci: string[]): void {
  const wrap = $('#game-opening') as HTMLDivElement;
  const ecoEl = $('#game-opening-eco') as HTMLSpanElement;
  const nameEl = $('#game-opening-name') as HTMLSpanElement;
  const match = openingForMoves(mainlineUci);
  if (!match) {
    wrap.hidden = true;
    return;
  }
  wrap.hidden = false;
  ecoEl.textContent = match.eco;
  nameEl.textContent = match.name;
}

function renderBestMoveChip(snapshot: EngineSnapshot): void {
  const chip = $('#best-move') as HTMLDivElement;
  const sanBtn = $('#best-move-san') as HTMLButtonElement;
  const scoreEl = $('#best-move-score') as HTMLSpanElement;
  if (!snapshot.enabled || snapshot.failed || engineTerminal) {
    chip.hidden = true;
    bestMoveSan = '';
    return;
  }
  const shown = displayLines(snapshot);
  const top = shown.lines[0];
  const san = snapshot.fen && top?.pv[0] ? uciLineToSan(snapshot.fen, [top.pv[0]], 1)[0] ?? '' : '';
  if (!san || !top || !snapshot.fen) {
    chip.hidden = true;
    bestMoveSan = '';
    return;
  }
  chip.hidden = false;
  if (san !== bestMoveSan) {
    bestMoveSan = san;
    sanBtn.textContent = san;
    const uci = top.pv[0];
    sanBtn.onclick = () => commitMove(uci);
  }
  scoreEl.textContent = formatWhiteScore(top.scoreType, top.score, snapshot.fen);
}

function renderEngineTerminal(): void {
  const depthEl = $('#engine-depth') as HTMLSpanElement;
  const emptyEl = $('#engine-empty') as HTMLParagraphElement;
  const idleEl = $('#engine-idle') as HTMLParagraphElement;
  const listEl = $('#engine-lines') as HTMLOListElement;
  depthEl.textContent = 'game over';
  emptyEl.hidden = true;
  idleEl.hidden = false;
  idleEl.textContent = engineTerminal ?? 'Game over.';
  listEl.innerHTML = '';
  lastPvSignature = '';
  bestArrowKey = '';
  bestMoveSan = '';
  ($('#best-move') as HTMLDivElement).hidden = true;
  terminalEvalBar();
}

function renderCaptured(fen: string): void {
  const info = captures(fen);
  const whiteEl = $('#captured-white');
  const blackEl = $('#captured-black');
  whiteEl.innerHTML = '';
  blackEl.innerHTML = '';
  for (const role of info.byWhite) {
    whiteEl.appendChild(pieceSprite(CHAR_TO_ROLE[role], 'black', 20));
  }
  for (const role of info.byBlack) {
    blackEl.appendChild(pieceSprite(CHAR_TO_ROLE[role], 'white', 20));
  }
  const diff = $('#material-diff');
  if (info.diff > 0) diff.textContent = `+${info.diff} White`;
  else if (info.diff < 0) diff.textContent = `+${-info.diff} Black`;
  else diff.textContent = '';
}

function renderNav(): void {
  ($('#nav-start') as HTMLButtonElement).disabled = editorMode || !game.canGoBack();
  ($('#nav-back') as HTMLButtonElement).disabled = editorMode || !game.canGoBack();
  ($('#nav-forward') as HTMLButtonElement).disabled = editorMode || !game.canGoForward();
  ($('#nav-end') as HTMLButtonElement).disabled = editorMode || !game.canGoForward();
}

function renderResultBadge(): void {
  const badge = $('#result-badge');
  const result = editorMode ? '*' : game.result();
  badge.hidden = result === '*';
  badge.textContent = result === '*' ? '' : result;
}

function renderGraph(): void {
  const mainline = game.mainline();
  const points: { ply: number; win: number }[] = [];
  const startEval = game.evalFor(game.rootFen);
  if (startEval !== undefined) {
    points.push({ ply: 0, win: winProbability(startEval) });
  }
  for (const node of mainline) {
    const cp = game.evalFor(node.fen);
    if (cp !== undefined) points.push({ ply: node.depth, win: winProbability(cp) });
  }
  const active = game.activeNode();
  graph.update(points, active.parent === null ? 0 : active.depth);
  ($('#graph-empty') as HTMLParagraphElement).textContent =
    points.length === 0
      ? 'Evaluation appears here as Stockfish works through the game.'
      : points.length < mainline.length + 1
        ? 'Filling in the graph as more positions are analyzed…'
        : 'Evaluation across the main line. Click the graph to jump.';
}

// ---------- engine panel ----------

function initEngineControls(): void {
  const toggle = $('#engine-toggle') as HTMLInputElement;
  toggle.checked = engine.enabled;
  toggle.addEventListener('change', () => {
    engine.setEnabled(toggle.checked);
    cloudRequestedKey = '';
    lastPvSignature = '';
    if (toggle.checked) maybeRefreshCloud(currentFen());
  });

  const multipv = $('#multipv') as HTMLSelectElement;
  multipv.value = String(settings.multipv);
  engine.setMultiPV(settings.multipv);
  multipv.addEventListener('change', () => {
    settings.multipv = Number(multipv.value);
    writeSetting('fianchetto:multipv', settings.multipv);
    engine.setMultiPV(settings.multipv);
    lastPvSignature = '';
  });

  const depthCap = $('#depth-cap') as HTMLSelectElement;
  depthCap.value = String(settings.depthCap);
  engine.setDepthCap(settings.depthCap);
  depthCap.addEventListener('change', () => {
    settings.depthCap = Number(depthCap.value);
    writeSetting('fianchetto:depth-cap', settings.depthCap);
    engine.setDepthCap(settings.depthCap);
    lastPvSignature = '';
  });

  const bestArrow = $('#best-arrow') as HTMLInputElement;
  bestArrow.checked = settings.bestArrow;
  bestArrow.addEventListener('change', () => {
    settings.bestArrow = bestArrow.checked;
    writeSetting('fianchetto:best-arrow', settings.bestArrow);
    bestArrowKey = '';
    updateAll();
  });

  const coordinates = $('#coordinates') as HTMLInputElement;
  coordinates.checked = settings.coordinates;
  coordinates.addEventListener('change', () => {
    settings.coordinates = coordinates.checked;
    writeSetting('fianchetto:coordinates', settings.coordinates);
    updateAll();
  });

  const sound = $('#sound') as HTMLInputElement;
  sound.checked = sounds.enabled;
  sound.addEventListener('change', () => sounds.setEnabled(sound.checked));

  const blindfold = $('#blindfold') as HTMLInputElement;
  blindfold.checked = settings.blindfold;
  blindfold.addEventListener('change', () => {
    settings.blindfold = blindfold.checked;
    writeSetting('fianchetto:blindfold', settings.blindfold);
    updateAll();
  });

  const cloudEval = $('#cloud-eval') as HTMLInputElement;
  cloudEval.checked = settings.cloudEval;
  cloudEval.addEventListener('change', () => {
    settings.cloudEval = cloudEval.checked;
    writeSetting('fianchetto:cloud-eval', settings.cloudEval);
    if (settings.cloudEval) {
      cloudRequestedKey = '';
      lastPvSignature = '';
      maybeRefreshCloud(currentFen());
    } else {
      cloudLines = null;
      lastPvSignature = '';
      if (lastEngineSnapshot) {
        renderEvalBar(lastEngineSnapshot);
        renderEngineLines(lastEngineSnapshot);
        updateBestArrow(lastEngineSnapshot);
      }
    }
  });

  engine.onUpdate(snapshot => {
    lastEngineSnapshot = snapshot;
    if (engineTerminal) {
      renderEngineTerminal();
      return;
    }
    renderEvalBar(snapshot);
    renderEngineLines(snapshot);
    if (snapshot.fen && !editorMode) {
      const line = displayLines(snapshot).lines[0];
      if (line) {
        game.noteEval(snapshot.fen, whitePov(line.scoreType, line.score, snapshot.fen));
        renderGraph();
      }
    }
    updateBestArrow(snapshot);
    maybeRefreshCloud(snapshot.fen ?? currentFen());
  });
}

/**
 * Choose which lines to show: the deeper of the local worker's lines and the
 * Lichess cloud eval for this position (when enabled and known).
 */
function displayLines(snapshot: EngineSnapshot): { lines: EngineLine[]; depth: number; nps: number | null; searching: boolean; source: 'local' | 'cloud' } {
  const key = snapshot.fen ? fenKey(snapshot.fen) : null;
  if (key && cloudLines && cloudLines.fenKey === key && cloudLines.lines.length > 0) {
    const localDepth = snapshot.lines[0]?.depth ?? snapshot.depth;
    if (cloudLines.depth >= localDepth) {
      return { lines: cloudLines.lines, depth: cloudLines.depth, nps: null, searching: false, source: 'cloud' };
    }
  }
  return { lines: snapshot.lines, depth: snapshot.depth, nps: snapshot.nps, searching: snapshot.searching, source: 'local' };
}

function maybeRefreshCloud(fen: string | null): void {
  if (!fen || !settings.cloudEval || !engine.enabled || engineTerminal) return;
  const key = fenKey(fen);
  if (key === cloudRequestedKey) return;
  cloudRequestedKey = key;
  const cached = cachedCloudEval(fen);
  if (cached !== undefined) {
    if (cached) applyCloudResult(cached);
    return;
  }
  void fetchCloudEval(fen, settings.multipv).then(result => {
    if (result) applyCloudResult(result);
  });
}

function applyCloudResult(result: CloudResult): void {
  const key = result.fenKey;
  if (fenKey(currentFen()) !== key) return; // user navigated elsewhere
  const lines: EngineLine[] = result.lines.map(line => ({
    multipv: line.multipv,
    depth: line.depth,
    scoreType: line.scoreType,
    score: line.score,
    nodes: null,
    nps: null,
    pv: line.pv,
  }));
  if (cloudLines && cloudLines.fenKey === key && cloudLines.depth >= result.depth) return;
  cloudLines = { fenKey: key, depth: result.depth, lines };
  const snapshot = lastEngineSnapshot;
  if (snapshot) {
    renderEvalBar(snapshot);
    renderEngineLines(snapshot);
    updateBestArrow(snapshot);
    if (snapshot.fen && !editorMode) {
      const top = displayLines(snapshot).lines[0];
      if (top) {
        game.noteEval(snapshot.fen, whitePov(top.scoreType, top.score, snapshot.fen));
        renderGraph();
      }
    }
  }
}

function renderEvalBar(snapshot: EngineSnapshot): void {
  const fill = $('#evalbar-fill') as HTMLDivElement;
  const scoreEl = $('#evalbar-score') as HTMLSpanElement;
  if (!snapshot.enabled) {
    fill.style.height = '50%';
    scoreEl.textContent = 'off';
    return;
  }
  const line = displayLines(snapshot).lines[0];
  if (!line || !snapshot.fen) {
    fill.style.height = '50%';
    scoreEl.textContent = '–';
    return;
  }
  const white = whitePov(line.scoreType, line.score, snapshot.fen);
  const win = line.scoreType === 'mate' ? (white > 0 ? 1 : 0) : winProbability(white);
  fill.style.height = `${(win * 100).toFixed(1)}%`;
  scoreEl.textContent = formatWhiteScore(line.scoreType, line.score, snapshot.fen);
}

function renderEngineLines(snapshot: EngineSnapshot): void {
  const depthEl = $('#engine-depth') as HTMLSpanElement;
  const emptyEl = $('#engine-empty') as HTMLParagraphElement;
  const idleEl = $('#engine-idle') as HTMLParagraphElement;
  const listEl = $('#engine-lines') as HTMLOListElement;

  if (!snapshot.enabled) {
    depthEl.textContent = 'engine off';
    emptyEl.hidden = false;
    emptyEl.textContent = "Engine is off. Turn it on to see Stockfish's top moves.";
    idleEl.hidden = true;
    listEl.innerHTML = '';
    lastPvSignature = '';
    renderBestMoveChip(snapshot);
    return;
  }

  if (snapshot.failed) {
    depthEl.textContent = 'engine failed';
    emptyEl.hidden = false;
    emptyEl.textContent = 'Stockfish could not be loaded in this browser. Reload the page; if the problem persists, your browser may be blocking WebAssembly.';
    idleEl.hidden = true;
    listEl.innerHTML = '';
    lastPvSignature = '';
    renderBestMoveChip(snapshot);
    return;
  }
  emptyEl.hidden = true;

  const shown = displayLines(snapshot);

  if (shown.lines.length === 0) {
    idleEl.hidden = false;
    idleEl.textContent = 'Stockfish is starting…';
    listEl.innerHTML = '';
    depthEl.textContent = snapshot.searching ? 'depth …' : 'starting…';
    lastPvSignature = '';
    renderBestMoveChip(snapshot);
    return;
  }
  idleEl.hidden = true;

  depthEl.textContent =
    shown.source === 'cloud'
      ? `depth ${shown.depth} · cloud`
      : shown.searching
        ? `depth ${shown.depth} · ${((shown.nps ?? 0) / 1000).toFixed(0)}k n/s`
        : `depth ${shown.depth}`;

  renderBestMoveChip(snapshot);

  const signature = shown.source + '|' + shown.lines
    .map(line => `${line.multipv}:${line.scoreType}${line.score}@${line.depth}:${line.pv.join(' ')}`)
    .join('|');
  if (signature === lastPvSignature) return;
  lastPvSignature = signature;

  listEl.innerHTML = '';
  const fen = snapshot.fen ?? game.activeNode().fen;
  for (const line of shown.lines) {
    const item = document.createElement('li');
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'pv-line';
    const hint = document.createElement('span');
    hint.className = 'visually-hidden';
    const firstSan = uciLineToSan(fen, line.pv, 1)[0];
    hint.textContent = firstSan ? `Play ${firstSan} from this position:` : 'Play the first move of this line:';
    button.appendChild(hint);
    const evalSpan = document.createElement('span');
    evalSpan.className = 'pv-eval';
    evalSpan.textContent = formatWhiteScore(line.scoreType, line.score, fen);
    const movesSpan = document.createElement('span');
    movesSpan.className = 'pv-moves';
    movesSpan.textContent = uciLineToSan(fen, line.pv, 12).join(' ');
    button.append(evalSpan, movesSpan);
    button.addEventListener('click', () => {
      const first = line.pv[0];
      if (first) commitMove(first);
    });
    item.appendChild(button);
    listEl.appendChild(item);
  }
}

function updateBestArrow(snapshot: EngineSnapshot): void {
  if (editorMode) return;
  const move = settings.bestArrow && !settings.blindfold && !engineTerminal
    ? displayLines(snapshot).lines[0]?.pv[0] ?? ''
    : '';
  if (move === bestArrowKey) return;
  bestArrowKey = move;
  board.sync({
    fen: currentFen(),
    orientation,
    coordinates: settings.coordinates,
    lastMove: (() => {
      const active = game.activeNode();
      return active.parent ? [active.uci.slice(0, 2), active.uci.slice(2, 4)] : null;
    })(),
    check: tryPositionFor(currentFen())?.isCheck() ?? false,
    position: tryPositionFor(currentFen()) ?? gamePosition(),
    editorMode,
    shapes: currentBestShapes(),
  });
}

// ---------- explorer + tablebase ----------

let explorerSource: ExplorerSource = 'masters';
const lichessFilters = {
  ratings: [1600, 1800, 2000, 2200, 2500],
  speeds: ['bullet', 'blitz', 'rapid', 'classical'],
};
let playerQuery: { name: string; color: 'white' | 'black' | 'both' } = { name: '', color: 'both' };
let explorerTimer = 0;
let explorerAbort: AbortController | null = null;
let tablebaseTimer = 0;
let tablebaseAbort: AbortController | null = null;
let lastExplorerKey = '';

function initExplorerControls(): void {
  const sourceButtons = Array.from(document.querySelectorAll<HTMLButtonElement>('.explorer-source .seg-btn'));
  for (const button of sourceButtons) {
    button.addEventListener('click', () => {
      explorerSource = button.dataset.source as ExplorerSource;
      for (const b of sourceButtons) {
        b.classList.toggle('is-active', b === button);
        b.setAttribute('aria-pressed', String(b === button));
      }
      ($('#explorer-filters-lichess') as HTMLDivElement).hidden = explorerSource !== 'lichess';
      ($('#explorer-filters-player') as HTMLDivElement).hidden = explorerSource !== 'player';
      lastExplorerKey = '';
      void refreshExplorer();
    });
  }

  const ratingWrap = $('#rating-chips');
  for (const rating of [1600, 1800, 2000, 2200, 2500]) {
    ratingWrap.appendChild(
      makeChip(String(rating), true, pressed => {
        lichessFilters.ratings = pressed
          ? [...new Set([...lichessFilters.ratings, rating])].sort((a, b) => a - b)
          : lichessFilters.ratings.filter(r => r !== rating);
        lastExplorerKey = '';
        void refreshExplorer();
      }),
    );
  }
  const speedWrap = $('#speed-chips');
  for (const speed of ['bullet', 'blitz', 'rapid', 'classical']) {
    speedWrap.appendChild(
      makeChip(speed, true, pressed => {
        lichessFilters.speeds = pressed
          ? [...new Set([...lichessFilters.speeds, speed])]
          : lichessFilters.speeds.filter(s => s !== speed);
        lastExplorerKey = '';
        void refreshExplorer();
      }),
    );
  }

  const playerInput = $('#player-name') as HTMLInputElement;
  const playerColor = $('#player-color') as HTMLSelectElement;
  playerInput.addEventListener('input', () => {
    playerQuery = { ...playerQuery, name: playerInput.value };
  });
  playerColor.addEventListener('change', () => {
    playerQuery = { ...playerQuery, color: playerColor.value as typeof playerQuery.color };
  });
  ($('#player-apply') as HTMLButtonElement).addEventListener('click', () => {
    playerQuery = { name: playerInput.value.trim(), color: playerColor.value as typeof playerQuery.color };
    lastExplorerKey = '';
    void refreshExplorer();
  });
}

function makeChip(label: string, pressed: boolean, onToggle: (pressed: boolean) => void): HTMLButtonElement {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'chip';
  button.textContent = label;
  button.setAttribute('aria-pressed', String(pressed));
  button.addEventListener('click', () => {
    const next = button.getAttribute('aria-pressed') !== 'true';
    button.setAttribute('aria-pressed', String(next));
    onToggle(next);
  });
  return button;
}

function scheduleExplorerRefresh(): void {
  window.clearTimeout(explorerTimer);
  explorerTimer = window.setTimeout(() => void refreshExplorer(), 350);
}

async function refreshExplorer(): Promise<void> {
  if (editorMode) return;
  const fen = game.activeNode().fen;
  const filterKey =
    explorerSource === 'lichess'
      ? `${lichessFilters.ratings.join(',')}/${lichessFilters.speeds.join(',')}`
      : explorerSource === 'player'
        ? `${playerQuery.name}/${playerQuery.color}`
        : '';
  const key = `${explorerSource}|${fen}|${filterKey}`;
  if (key === lastExplorerKey) return;
  explorerAbort?.abort();
  const controller = new AbortController();
  explorerAbort = controller;
  const status = $('#explorer-status');
  status.classList.remove('is-error');
  status.textContent = 'Loading games…';
  try {
    const data = await queryExplorer(explorerSource, fen, lichessFilters, playerQuery, controller.signal);
    if (controller.signal.aborted) return;
    lastExplorerKey = key;
    renderExplorer(data);
  } catch (error) {
    if (controller.signal.aborted) return;
    const message = error instanceof Error ? error.message : '';
    status.classList.add('is-error');
    status.textContent = message.includes('username')
      ? message
      : 'Could not reach the Lichess opening explorer. Check your connection and try again.';
    const retry = document.createElement('button');
    retry.type = 'button';
    retry.className = 'retry';
    retry.textContent = 'Retry';
    retry.addEventListener('click', () => {
      lastExplorerKey = '';
      void refreshExplorer();
    });
    status.appendChild(retry);
    $('#explorer-body').innerHTML = '';
    ($('#opening-name') as HTMLParagraphElement).textContent = '';
  }
}

function renderExplorer(data: ExplorerData): void {
  const opening = $('#opening-name');
  if (data.opening) {
    opening.innerHTML = '';
    const eco = document.createElement('strong');
    eco.textContent = data.opening.eco;
    opening.append(eco, document.createTextNode(` · ${data.opening.name}`));
  } else {
    opening.textContent = '';
  }

  const body = $('#explorer-body');
  body.innerHTML = '';
  const status = $('#explorer-status');
  status.classList.remove('is-error');

  if (data.moves.length === 0) {
    status.textContent = 'No games for this position in the selected database.';
    return;
  }
  status.textContent = `${data.totalGames.toLocaleString()} games reached this position`;

  for (const move of data.moves) {
    const row = document.createElement('tr');

    const moveCell = document.createElement('td');
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'explorer-move';
    button.textContent = move.san;
    button.addEventListener('click', () => commitMove(move.uci));
    moveCell.appendChild(button);

    const barCell = document.createElement('td');
    const total = Math.max(1, move.total);
    const bar = document.createElement('span');
    bar.className = 'wdl-bar';
    bar.setAttribute(
      'title',
      `White ${move.white.toLocaleString()} · Draw ${move.draws.toLocaleString()} · Black ${move.black.toLocaleString()}`,
    );
    const w = document.createElement('span');
    w.className = 'w';
    w.style.width = `${(move.white / total) * 100}%`;
    const d = document.createElement('span');
    d.className = 'd';
    d.style.width = `${(move.draws / total) * 100}%`;
    const b = document.createElement('span');
    b.className = 'b';
    b.style.width = `${(move.black / total) * 100}%`;
    bar.append(w, d, b);
    const counts = document.createElement('span');
    counts.className = 'wdl-counts';
    counts.textContent = `${pct(move.white, total)} · ${pct(move.draws, total)} · ${pct(move.black, total)}`;
    barCell.append(bar, counts);

    const gamesCell = document.createElement('td');
    gamesCell.className = 'num';
    gamesCell.textContent = move.total.toLocaleString();

    row.append(moveCell, barCell, gamesCell);
    body.appendChild(row);
  }
}

function pct(part: number, total: number): string {
  return `${Math.round((part / total) * 100)}%`;
}

function scheduleTablebaseRefresh(): void {
  window.clearTimeout(tablebaseTimer);
  tablebaseTimer = window.setTimeout(() => void refreshTablebase(), 350);
}

async function refreshTablebase(): Promise<void> {
  const block = $('#tablebase');
  if (editorMode) {
    block.hidden = true;
    return;
  }
  const fen = game.activeNode().fen;
  if (!tablebaseEligible(fen)) {
    block.hidden = true;
    return;
  }
  tablebaseAbort?.abort();
  const controller = new AbortController();
  tablebaseAbort = controller;
  block.hidden = false;
  const verdictEl = $('#tb-verdict');
  verdictEl.textContent = 'Loading…';
  verdictEl.className = 'verdict';
  ($('#tb-dtz') as HTMLSpanElement).textContent = '';
  ($('#tb-moves') as HTMLParagraphElement).textContent = '';
  try {
    const data = await queryTablebase(fen, controller.signal);
    if (controller.signal.aborted) return;
    const verdict = verdictText(data.category);
    verdictEl.textContent = verdict.label;
    verdictEl.className = `verdict ${verdict.tone}`;
    ($('#tb-dtz') as HTMLSpanElement).textContent =
      data.dtz === null ? '· DTZ n/a' : `· DTZ ${Math.abs(data.dtz)}`;
    const best = data.moves
      .slice(0, 3)
      .map(move => `${move.san} (${verdictText(move.category).label.toLowerCase()})`)
      .join(', ');
    ($('#tb-moves') as HTMLParagraphElement).textContent = best ? `Top moves: ${best}` : '';
  } catch {
    if (controller.signal.aborted) return;
    verdictEl.textContent = 'Unavailable';
    verdictEl.className = 'verdict';
    ($('#tb-dtz') as HTMLSpanElement).textContent = '· could not reach the Lichess tablebase';
    ($('#tb-moves') as HTMLParagraphElement).textContent = '';
  }
}

// ---------- tabs ----------

function initTabs(): void {
  const tabs = Array.from(document.querySelectorAll<HTMLButtonElement>('.tabs [role="tab"]'));
  const activate = (tab: HTMLButtonElement) => {
    for (const candidate of tabs) {
      const selected = candidate === tab;
      candidate.setAttribute('aria-selected', String(selected));
      candidate.tabIndex = selected ? 0 : -1;
      const panel = document.getElementById(candidate.getAttribute('aria-controls') ?? '');
      if (panel) panel.hidden = !selected;
    }
    const nextEditorMode = tab.id === 'tab-editor';
    if (nextEditorMode !== editorMode) {
      editorMode = nextEditorMode;
      if (editorMode) {
        pickedSquare = null;
        editorTool = null;
        loadEditorFromFen(game.activeNode().fen);
        ($('#editor-error') as HTMLParagraphElement).hidden = true;
        syncPaletteButtons($('#palette'));
      }
      updateAll();
    }
  };
  for (const tab of tabs) {
    tab.addEventListener('click', () => activate(tab));
    tab.addEventListener('keydown', event => {
      if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
      event.preventDefault();
      const index = tabs.indexOf(tab);
      const delta = event.key === 'ArrowRight' ? 1 : -1;
      const next = tabs[(index + delta + tabs.length) % tabs.length];
      next.focus();
      activate(next);
    });
  }
}

// ---------- editor ----------

function loadEditorFromFen(fen: string): void {
  editorPieces = new Map();
  const boardPart = fen.split(/\s+/)[0] ?? '';
  let rank = 8;
  let file = 0;
  for (const ch of boardPart) {
    if (ch === '/') {
      rank -= 1;
      file = 0;
      continue;
    }
    if (/\d/.test(ch)) {
      file += Number(ch);
      continue;
    }
    const role = CHAR_TO_ROLE[ch.toLowerCase()];
    const color = ch === ch.toUpperCase() ? 'white' : 'black';
    if (role) editorPieces.set(String.fromCharCode(97 + file) + String(rank), { role, color });
    file += 1;
  }
  pickedSquare = null;
  const turnSelect = $('#editor-turn') as HTMLSelectElement;
  turnSelect.value = (fen.split(/\s+/)[1] ?? 'w') === 'b' ? 'b' : 'w';
  syncEditorPosition();
}

function buildEditorFen(): string {
  const ranks: string[] = [];
  for (let rank = 8; rank >= 1; rank -= 1) {
    let row = '';
    let empties = 0;
    for (let file = 0; file < 8; file += 1) {
      const key = String.fromCharCode(97 + file) + String(rank);
      const piece = editorPieces.get(key);
      if (!piece) {
        empties += 1;
        continue;
      }
      if (empties > 0) {
        row += String(empties);
        empties = 0;
      }
      const char = ROLE_TO_CHAR[piece.role] ?? 'p';
      row += piece.color === 'white' ? char.toUpperCase() : char;
    }
    if (empties > 0) row += String(empties);
    ranks.push(row);
  }
  const turn = ($('#editor-turn') as HTMLSelectElement).value === 'b' ? 'b' : 'w';
  return `${ranks.join('/')} ${turn} ${castlingRights() || '-'} - 0 1`;
}

function castlingRights(): string {
  const has = (square: string, role: string, color: string) => {
    const piece = editorPieces.get(square);
    return piece?.role === role && piece.color === color;
  };
  const allowed: Record<string, boolean> = {
    K: has('e1', 'king', 'white') && has('h1', 'rook', 'white'),
    Q: has('e1', 'king', 'white') && has('a1', 'rook', 'white'),
    k: has('e8', 'king', 'black') && has('h8', 'rook', 'black'),
    q: has('e8', 'king', 'black') && has('a8', 'rook', 'black'),
  };
  let result = '';
  for (const box of Array.from(document.querySelectorAll<HTMLInputElement>('.castling-set input[type="checkbox"]'))) {
    const code = box.value;
    box.disabled = !allowed[code];
    if (!allowed[code]) box.checked = false;
    if (box.checked && allowed[code]) result += code;
  }
  return result;
}

function syncEditorPosition(): void {
  const error = $('#editor-error');
  error.hidden = true;
  const fen = buildEditorFen();
  const pos = tryPositionFor(fen);
  board.sync({
    fen,
    orientation,
    coordinates: settings.coordinates,
    lastMove: null,
    check: pos?.isCheck() ?? false,
    position: pos ?? undefined,
    editorMode: true,
    shapes: [],
  });
  renderCaptured(fen);
  renderNav();
  if (pos) engine.analyze(fen);
}

function initEditorControls(): void {
  const palette = $('#palette');
  const pieces: Array<{ role: string; color: string }> = [];
  for (const color of ['white', 'black']) {
    for (const role of ['king', 'queen', 'rook', 'bishop', 'knight', 'pawn']) {
      pieces.push({ role, color });
    }
  }
  for (const piece of pieces) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'palette-btn';
    button.setAttribute('aria-pressed', 'false');
    button.setAttribute('aria-label', `Place ${piece.color} ${piece.role}`);
    button.appendChild(pieceSprite(piece.role, piece.color, 40));
    button.dataset.tool = `${piece.color}-${piece.role}`;
    button.addEventListener('click', () => {
      const isSame =
        editorTool?.type === 'piece' && editorTool.role === piece.role && editorTool.color === piece.color;
      editorTool = isSame ? null : { type: 'piece', role: piece.role, color: piece.color };
      pickedSquare = null;
      syncPaletteButtons(palette);
    });
    palette.appendChild(button);
  }
  const eraser = document.createElement('button');
  eraser.type = 'button';
  eraser.className = 'palette-btn';
  eraser.dataset.tool = 'erase';
  eraser.setAttribute('aria-pressed', 'false');
  eraser.textContent = 'Erase';
  eraser.addEventListener('click', () => {
    editorTool = editorTool?.type === 'erase' ? null : { type: 'erase' };
    pickedSquare = null;
    syncPaletteButtons(palette);
  });
  palette.appendChild(eraser);

  ($('#editor-startpos') as HTMLButtonElement).addEventListener('click', () => loadEditorFromFen(STARTING_FEN));
  ($('#editor-clear') as HTMLButtonElement).addEventListener('click', () => {
    editorPieces = new Map();
    pickedSquare = null;
    syncEditorPosition();
  });
  ($('#editor-turn') as HTMLSelectElement).addEventListener('change', syncEditorPosition);
  for (const box of Array.from(
    document.querySelectorAll<HTMLInputElement>('.castling-set input[type="checkbox"]'),
  )) {
    box.addEventListener('change', syncEditorPosition);
  }
  ($('#editor-analyze') as HTMLButtonElement).addEventListener('click', analyzeEditorPosition);
}

function syncPaletteButtons(palette: HTMLElement): void {
  for (const button of Array.from(palette.querySelectorAll<HTMLButtonElement>('.palette-btn'))) {
    const tool = button.dataset.tool ?? '';
    let active = false;
    if (editorTool?.type === 'erase') active = tool === 'erase';
    else if (editorTool?.type === 'piece') active = tool === `${editorTool.color}-${editorTool.role}`;
    button.setAttribute('aria-pressed', String(active));
  }
}

function analyzeEditorPosition(): void {
  const error = $('#editor-error');
  const fail = (message: string) => {
    error.textContent = message;
    error.hidden = false;
  };
  const fen = buildEditorFen();
  const kings = [...editorPieces.values()].filter(piece => piece.role === 'king');
  const whiteKings = kings.filter(piece => piece.color === 'white').length;
  const blackKings = kings.filter(piece => piece.color === 'black').length;
  if (whiteKings !== 1 || blackKings !== 1) {
    fail('Both sides need exactly one king.');
    return;
  }
  // The side not to move cannot be in check.
  const setup = parseFen(fen);
  if (setup.isErr) {
    fail('That position is not legal. Check the placement and try again.');
    return;
  }
  const flippedSetup = { ...setup.value, turn: setup.value.turn === 'white' ? 'black' : 'white' } as typeof setup.value;
  const flipped = Chess.fromSetup(flippedSetup);
  if (flipped.isOk && flipped.value.isCheck()) {
    fail('The side not to move is in check, which is impossible. Move the placed pieces apart or change the turn.');
    return;
  }
  game.reset(undefined, fen);
  editorMode = false;
  (document.getElementById('tab-engine') as HTMLButtonElement).click();
  showToast('Position loaded');
  updateAll();
}

// ---------- nav, flip, keyboard ----------

function initNav(): void {
  ($('#nav-start') as HTMLButtonElement).addEventListener('click', () => game.goStart());
  ($('#nav-back') as HTMLButtonElement).addEventListener('click', () => game.goBack());
  ($('#nav-forward') as HTMLButtonElement).addEventListener('click', () => game.goForward());
  ($('#nav-end') as HTMLButtonElement).addEventListener('click', () => game.goEnd());
  ($('#flip-board') as HTMLButtonElement).addEventListener('click', flipOrientation);
}

function flipOrientation(): void {
  orientation = orientation === 'white' ? 'black' : 'white';
  settings.orientation = orientation;
  writeSetting('fianchetto:orientation', orientation);
  updateAll();
}

function initKeyboard(): void {
  document.addEventListener('keydown', event => {
    const target = event.target as HTMLElement | null;
    const inField = target && /^(input|textarea|select)$/i.test(target.tagName);
    const modalOpen = !(document.getElementById('modal-backdrop') as HTMLDivElement).hidden;
    const broadcastsOpen = document.body.classList.contains('broadcasts-open');
    if (inField || modalOpen || broadcastsOpen) return;
    switch (event.key) {
      case 'ArrowLeft':
        event.preventDefault();
        game.goBack();
        break;
      case 'ArrowRight':
        event.preventDefault();
        game.goForward();
        break;
      case 'Home':
        event.preventDefault();
        game.goStart();
        break;
      case 'End':
        event.preventDefault();
        game.goEnd();
        break;
      case 'f':
      case 'F':
        flipOrientation();
        break;
      default:
        break;
    }
  });
}


// ---------- SAN / UCI move input ----------

function playNotation(text: string): boolean {
  if (editorMode) return false;
  const pos = gamePosition();
  const sanMove = parseSan(pos, text);
  if (sanMove) {
    commitMove(makeUci(sanMove));
    return true;
  }
  const uciMove = parseUci(text.toLowerCase());
  if (uciMove && pos.isLegal(uciMove)) {
    commitMove(makeUci(uciMove));
    return true;
  }
  return false;
}

function initSanInput(): void {
  const form = $('#san-form') as HTMLFormElement;
  const input = $('#san-input') as HTMLInputElement;
  const hint = $('#san-hint');
  form.addEventListener('submit', event => {
    event.preventDefault();
    const raw = input.value.trim();
    if (!raw) return;
    if (playNotation(raw)) {
      input.value = '';
      hint.hidden = true;
      input.removeAttribute('aria-invalid');
    } else {
      hint.hidden = false;
      input.setAttribute('aria-invalid', 'true');
      input.select();
    }
  });
  input.addEventListener('input', () => {
    hint.hidden = true;
    input.removeAttribute('aria-invalid');
  });
}

// ---------- review (simplified local accuracy pass) ----------

const REVIEW_DEPTH = 11;

function mainlineKey(): string {
  return game.mainline().map(node => node.san).join(' ');
}

function hideReviewSummary(): void {
  const summary = $('#review-summary');
  summary.hidden = true;
  summary.textContent = '';
}

function maybeClearStaleReview(): void {
  if (reviewMap && mainlineKey() !== reviewSignature) {
    reviewMap = null;
    reviewSignature = '';
    hideReviewSummary();
  }
}

function reviewMark(loss: number): MoveReview {
  const wc = loss * 100;
  const pct = `${wc.toFixed(0)}%`;
  if (wc > 30) return { cls: 'blunder', label: '??', title: `Blunder, lost ${pct} winning chances (simplified model)` };
  if (wc > 20) return { cls: 'mistake', label: '?', title: `Mistake, lost ${pct} winning chances (simplified model)` };
  if (wc > 10) return { cls: 'inaccuracy', label: '?!', title: `Inaccuracy, lost ${pct} winning chances (simplified model)` };
  return { cls: 'excellent', label: '!', title: `Excellent, lost ${pct} winning chances (simplified model)` };
}

function accuracyFromWinChanceLoss(loss: number): number {
  // Adapted from lichess's published winning-chance → accuracy curve; engine depth is limited, so treat this as a rough guide.
  const wc = loss * 100;
  const acc = 103.1668 * Math.exp(-0.04354 * wc) - 3.1669;
  return Math.max(0, Math.min(100, acc));
}

function mean(values: number[]): number | null {
  return values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null;
}

function initReviewControls(): void {
  const button = $('#review-game') as HTMLButtonElement;
  const cancelButton = $('#review-cancel') as HTMLButtonElement;
  button.addEventListener('click', () => {
    void runReview();
  });
  cancelButton.addEventListener('click', () => {
    reviewCancel = true;
  });
}

async function runReview(): Promise<void> {
  if (reviewRunning) return;
  const line = game.mainline();
  if (line.length === 0) {
    showToast('Nothing to review yet, play or load a game first');
    return;
  }
  reviewRunning = true;
  reviewCancel = false;
  const runId = ++reviewRunId;
  const button = $('#review-game') as HTMLButtonElement;
  const cancelButton = $('#review-cancel') as HTMLButtonElement;
  const status = $('#review-status');
  button.disabled = true;
  button.setAttribute('aria-busy', 'true');
  cancelButton.hidden = false;
  hideReviewSummary();
  engine.stop();

  const positions = [game.rootFen, ...line.map(node => node.fen)];
  status.textContent = `Reviewing 0/${positions.length} positions at depth ${REVIEW_DEPTH}…`;
  try {
    const evals = await analyzePositions(
      positions,
      REVIEW_DEPTH,
      (done, total) => {
        if (runId === reviewRunId) status.textContent = `Reviewing ${done}/${total} positions at depth ${REVIEW_DEPTH}…`;
      },
      () => reviewCancel,
    );
    if (reviewCancel) {
      status.textContent = 'Review cancelled.';
      return;
    }
    if (runId !== reviewRunId) return;

    const marks = new Map<number, MoveReview>();
    const all: number[] = [];
    const white: number[] = [];
    const black: number[] = [];
    let blunders = 0;
    let mistakes = 0;
    let inaccuracies = 0;
    for (let i = 0; i < line.length; i += 1) {
      const before = evals[i];
      const after = evals[i + 1];
      if (before == null || after == null) continue;
      const moverWhite = turnOf(positions[i]) === 'w';
      const whiteBefore = winProbability(before);
      const whiteAfter = winProbability(after);
      const beforeChance = moverWhite ? whiteBefore : 1 - whiteBefore;
      const afterChance = moverWhite ? whiteAfter : 1 - whiteAfter;
      const loss = Math.max(0, beforeChance - afterChance);
      const acc = accuracyFromWinChanceLoss(loss);
      (moverWhite ? white : black).push(acc);
      all.push(acc);
      if (loss > 0.3) {
        marks.set(line[i].id, reviewMark(loss));
        blunders += 1;
      } else if (loss > 0.2) {
        marks.set(line[i].id, reviewMark(loss));
        mistakes += 1;
      } else if (loss > 0.1) {
        marks.set(line[i].id, reviewMark(loss));
        inaccuracies += 1;
      } else if (loss > 0.05) {
        marks.set(line[i].id, reviewMark(loss));
      }
    }
    reviewMap = marks;
    reviewSignature = mainlineKey();

    const overall = mean(all);
    const whiteMean = mean(white);
    const blackMean = mean(black);
    const summary = $('#review-summary');
    const parts = [
      `Accuracy <b>${overall === null ? 'n/a' : overall.toFixed(1)}</b>`,
      whiteMean === null ? '' : `White ${whiteMean.toFixed(1)} · Black ${blackMean === null ? 'n/a' : blackMean.toFixed(1)}`,
      `${inaccuracies} inaccurac${inaccuracies === 1 ? 'y' : 'ies'}, ${mistakes} mistake${mistakes === 1 ? '' : 's'}, ${blunders} blunder${blunders === 1 ? '' : 's'}`,
      `<small>Simplified local model, depth ${REVIEW_DEPTH}. Not lichess's review.</small>`,
    ].filter(Boolean);
    summary.innerHTML = parts.join(' · ');
    summary.hidden = false;
    status.textContent = '';
    updateAll();
  } finally {
    reviewRunning = false;
    button.removeAttribute('aria-busy');
    button.disabled = false;
    cancelButton.hidden = true;
    const fen = currentFen();
    if (tryPositionFor(fen)) engine.analyze(fen);
  }
}

// ---------- PGN / FEN / about ----------

function initGameActions(): void {
  ($('#import-pgn') as HTMLButtonElement).addEventListener('click', openImportModal);
  ($('#copy-pgn') as HTMLButtonElement).addEventListener('click', async () => {
    showToast((await copyText(game.exportPgn())) ? 'PGN copied' : 'Copy failed, the browser blocked the clipboard');
  });
  ($('#download-pgn') as HTMLButtonElement).addEventListener('click', () => {
    const blob = new Blob([game.exportPgn()], { type: 'application/x-chess-pgn' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = 'fianchetto.pgn';
    anchor.click();
    URL.revokeObjectURL(url);
    showToast('PGN downloaded');
  });
  ($('#copy-fen') as HTMLButtonElement).addEventListener('click', async () => {
    showToast((await copyText(currentFen())) ? 'FEN copied' : 'Copy failed, the browser blocked the clipboard');
  });
  ($('#load-fen') as HTMLButtonElement).addEventListener('click', openFenModal);
}

function openImportModal(): void {
  const body = buildModalBody(`
    <p>Paste a PGN game. Variations and comments are kept.</p>
    <textarea id="pgn-input" spellcheck="false" placeholder="[Event &quot;?&quot;]&#10;&#10;1. e4 e5 2. Nf3 …"></textarea>
    <p class="modal-error" id="pgn-error" hidden></p>
    <div class="modal-actions">
      <button type="button" class="btn btn-ghost" id="pgn-cancel">Cancel</button>
      <button type="button" class="btn btn-primary" id="pgn-load">Load game</button>
    </div>
  `);
  const close = openModal({ title: 'Import PGN', body });
  const textarea = body.querySelector<HTMLTextAreaElement>('#pgn-input')!;
  const error = body.querySelector<HTMLParagraphElement>('#pgn-error')!;
  body.querySelector<HTMLButtonElement>('#pgn-cancel')!.addEventListener('click', () => close());
  body.querySelector<HTMLButtonElement>('#pgn-load')!.addEventListener('click', () => {
    const text = textarea.value.trim();
    if (!text) {
      error.textContent = 'Paste a PGN first.';
      error.hidden = false;
      return;
    }
    const result = game.loadPgn(text);
    if (!result.ok) {
      error.textContent = result.error;
      error.hidden = false;
      return;
    }
    close();
    editorMode = false;
    (document.getElementById('tab-engine') as HTMLButtonElement).click();
    showToast('Game loaded');
    updateAll();
  });
}

function openBroadcastGame(pgn: string, label: string, options?: { silent?: boolean }): void {
  const result = game.loadPgn(pgn);
  if (!result.ok) {
    if (!options?.silent) showToast(result.error);
    return;
  }
  editorMode = false;
  reviewMap = null;
  reviewSignature = '';
  reviewRunId += 1;
  reviewCancel = false;
  reviewRunning = false;
  lastEngineSnapshot = null;
  cloudLines = null;
  cloudRequestedKey = '';
  lastPvSignature = '';
  bestArrowKey = '';
  bestMoveSan = '';
  (document.getElementById('tab-engine') as HTMLButtonElement).click();
  game.goEnd();
  if (!options?.silent) showToast(`Loaded ${label}`);
  updateAll();
}

function openFenModal(): void {
  const body = buildModalBody(`
    <p>Load any position by FEN. The Editor tab is a better fit for building a position from scratch.</p>
    <input type="text" id="fen-input" class="mono" spellcheck="false" autocomplete="off" placeholder="rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1" />
    <p class="modal-error" id="fen-error" hidden></p>
    <div class="modal-actions">
      <button type="button" class="btn btn-ghost" id="fen-cancel">Cancel</button>
      <button type="button" class="btn btn-primary" id="fen-load">Load position</button>
    </div>
  `);
  const close = openModal({ title: 'Load FEN', body });
  const input = body.querySelector<HTMLInputElement>('#fen-input')!;
  const error = body.querySelector<HTMLParagraphElement>('#fen-error')!;
  body.querySelector<HTMLButtonElement>('#fen-cancel')!.addEventListener('click', () => close());
  body.querySelector<HTMLButtonElement>('#fen-load')!.addEventListener('click', () => {
    const fen = input.value.trim();
    try {
      positionFor(fen);
    } catch {
      error.textContent = 'That FEN could not be parsed. Expected the six space-separated fields, e.g. the start position shown above.';
      error.hidden = false;
      return;
    }
    game.reset(undefined, fen);
    close();
    showToast('Position loaded');
    updateAll();
  });
}

function initAbout(): void {
  ($('#about-open') as HTMLButtonElement).addEventListener('click', () => {
    const body = buildModalBody(`
      <p>Fianchetto is a chess analysis board that runs entirely in your browser. Nothing about your games is uploaded, and there is no account to create.</p>
      <h3>How it works</h3>
      <p>Stockfish 19 (lite) is compiled to WebAssembly and evaluated locally in this tab. Opening statistics come from the Lichess master database and Lichess games; tablebase verdicts (seven pieces or fewer) come from the Lichess Syzygy service. When Lichess has a precomputed deep evaluation for your position, it is shown alongside yours (marked "cloud"); otherwise local Stockfish keeps working and you never wait on the network. Broadcasts fetch public tournament list, round boards/clocks and PGN feeds from the same provider; the broadcast endpoints fetch public tournament data, while the position lookups carry only the current position. The position lookups carry only the current position; broadcast requests carry no positions from your analysis board.</p>
      <h3>What is inside</h3>
      <p>Board navigation with full PGN support including variations and comments, an evaluation bar and graph, up to five engine lines, a best-move arrow, an opening explorer with rating and speed filters, a local opening book that names the line you are playing (works offline), 7-piece tablebase verdicts, a prominent best-move chip next to the engine lines, a position editor, PGN/FEN import and export, direct move input in SAN or UCI (<span class="mono">Nf3</span>, <span class="mono">exd5</span>, <span class="mono">O-O</span>, <span class="mono">g1f3</span>), a blindfold mode that hides the pieces and blurs the engine's suggested continuations (the move list stays readable), and a simplified game-review pass that flags inaccuracies, mistakes and blunders from a local fixed-depth search, and a broadcasts arena for live and upcoming tournaments with small boards, ticking clocks and one-click loading into analysis. That review is a rough guide in the spirit of lichess's accuracy pass, it is not lichess's model and does not reproduce their numbers. Fianchetto is an analysis board, not a chess server: no accounts, no saved games, no practice opponents.</p>
      <h3>Keyboard</h3>
      <p><span class="mono">←</span> previous move · <span class="mono">→</span> next move · <span class="mono">Home</span>/<span class="mono">End</span> first/last · <span class="mono">F</span> flip board</p>
      <h3>Licenses</h3>
      <p>Stockfish (GPLv3) · chessground (GPL-3.0) · chessops (GPL-3.0) · cburnett piece set (CC BY-SA) · Lichess opening, tablebase, cloud-eval and broadcast APIs</p>
      <p>Fianchetto is not affiliated with Lichess.</p>
    `);
    openModal({ title: 'About Fianchetto', body });
  });
}

// ---------- boot ----------

initTheme();
initNav();
initTabs();
initEngineControls();
initExplorerControls();
initEditorControls();
initGameActions();
initSanInput();
initReviewControls();
initAbout();
initBroadcasts({ openGame: openBroadcastGame, currentFen, notify: showToast });
initKeyboard();

game.onChange(() => updateAll());

updateAll();
