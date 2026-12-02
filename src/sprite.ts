export function pieceSprite(role: string, color: string, size = 22): HTMLSpanElement {
  const span = document.createElement('span');
  span.className = 'sprite';
  span.style.width = `${size}px`;
  span.style.height = `${size}px`;
  const wrap = document.createElement('span');
  wrap.className = 'cg-wrap';
  const piece = document.createElement('piece');
  piece.className = `${role} ${color}`;
  wrap.appendChild(piece);
  span.appendChild(wrap);
  return span;
}
