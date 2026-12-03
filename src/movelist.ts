import type { TreeNode } from './game';
import { game } from './game';

const NAG_GLYPHS: Record<number, string> = { 1: '!', 2: '?', 3: '!!', 4: '??', 5: '!?', 6: '?!' };

/** Per-node output of the simplified review pass, keyed by node id. */
export interface MoveReview {
  /** Short badge text such as "??" or "!". */
  label: string;
  /** Tooltip with the detail, e.g. "Blunder, lost 34% winning chances". */
  title: string;
  /** CSS class suffix: excellent | good | inaccuracy | mistake | blunder. */
  cls: string;
}

export function renderMoveList(
  container: HTMLElement,
  active: TreeNode,
  onNavigate: (node: TreeNode) => void,
  review?: ReadonlyMap<number, MoveReview>,
): void {
  container.innerHTML = '';
  const firstMain = game.root.children[0];
  if (!firstMain) {
    const empty = document.createElement('p');
    empty.className = 'movelist-empty';
    empty.textContent = 'No moves yet. Play from the start position, paste a PGN, or set up a position in the Editor tab.';
    container.appendChild(empty);
    return;
  }
  renderLine(firstMain, 0, container, false, active, onNavigate, review);
  container.querySelector('[aria-current="true"]')?.scrollIntoView({ block: 'nearest' });
}

function moveNumber(ply: number): number {
  return Math.floor(ply / 2) + 1;
}

function renderLine(
  start: TreeNode,
  plyStart: number,
  container: HTMLElement,
  isVariation: boolean,
  active: TreeNode,
  onNavigate: (node: TreeNode) => void,
  review?: ReadonlyMap<number, MoveReview>,
): void {
  let node: TreeNode | undefined = start;
  let ply = plyStart;
  let first = true;
  while (node) {
    const isWhite = ply % 2 === 0;
    if (isWhite || (first && isVariation)) {
      const num = document.createElement('span');
      num.className = 'move-num';
      num.textContent = `${moveNumber(ply)}${isWhite ? '.' : '…'}`;
      container.appendChild(num);
    }
    container.appendChild(moveButton(node, active, onNavigate));
    const reviewMark = review?.get(node.id);
    if (reviewMark) {
      const badge = document.createElement('span');
      badge.className = `review-badge review-${reviewMark.cls}`;
      badge.textContent = reviewMark.label;
      badge.title = reviewMark.title;
      badge.setAttribute('aria-label', reviewMark.title);
      container.appendChild(badge);
    }
    for (const nag of node.nags) {
      const glyph = NAG_GLYPHS[nag];
      if (glyph) {
        const nagEl = document.createElement('span');
        nagEl.className = 'move-nag';
        nagEl.textContent = ` ${glyph}`;
        container.appendChild(nagEl);
      }
    }
    if (node.comment) {
      renderComment(container, node.comment);
    }
    for (let i = 1; i < node.children.length; i += 1) {
      const alt = document.createElement('div');
      alt.className = 'variation';
      renderLine(node.children[i], ply, alt, true, active, onNavigate, review);
      container.appendChild(alt);
    }
    node = node.children[0];
    ply += 1;
    first = false;
  }
}

/** Render a PGN comment, surfacing [%eval] and [%clk] as compact inline badges. */
function renderComment(container: HTMLElement, raw: string): void {
  const tokens: HTMLElement[] = [];
  const evalMatch = raw.match(/\[%eval\s+([^\]]+)\]/);
  if (evalMatch) {
    const badge = document.createElement('span');
    badge.className = 'move-meta move-meta-eval';
    badge.textContent = evalMatch[1].trim().replace('#', 'M');
    badge.title = `Evaluation at this position: ${badge.textContent}`;
    tokens.push(badge);
  }
  const clockMatch = raw.match(/\[%clk\s+([^\]]+)\]/);
  if (clockMatch) {
    const badge = document.createElement('span');
    badge.className = 'move-meta move-meta-clk';
    badge.textContent = `◷ ${clockMatch[1].trim()}`;
    badge.title = `Clock: ${clockMatch[1].trim()}`;
    tokens.push(badge);
  }
  const rest = raw
    .replace(/\[%eval\s+[^\]]+\]/g, ' ')
    .replace(/\[%clk\s+[^\]]+\]/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim();
  if (tokens.length) {
    const line = document.createElement('span');
    line.className = 'move-meta-line';
    for (const token of tokens) line.appendChild(token);
    if (rest) {
      const inline = document.createElement('span');
      inline.className = 'move-comment move-comment-inline';
      inline.textContent = rest;
      line.appendChild(inline);
    }
    container.appendChild(line);
    return;
  }
  const comment = document.createElement('span');
  comment.className = 'move-comment';
  comment.textContent = raw;
  container.appendChild(comment);
}

function moveButton(
  node: TreeNode,
  active: TreeNode,
  onNavigate: (node: TreeNode) => void,
): HTMLButtonElement {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'move-btn';
  button.textContent = node.san;
  if (node.id === active.id) {
    button.setAttribute('aria-current', 'true');
  }
  button.addEventListener('click', () => onNavigate(node));
  return button;
}
