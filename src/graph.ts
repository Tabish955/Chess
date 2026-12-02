export interface GraphPoint {
  /** Ply index (0 = start position). */
  ply: number;
  /** Win probability 0..1 from White's perspective. */
  win: number;
}

export class EvalGraph {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private points: GraphPoint[] = [];
  private currentPly = 0;
  private onSeek: ((ply: number) => void) | null = null;
  private raf = 0;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D is not available in this browser.');
    this.ctx = ctx;
    this.canvas.addEventListener('click', event => {
      if (!this.onSeek || this.points.length === 0) return;
      const rect = this.canvas.getBoundingClientRect();
      const x = event.clientX - rect.left;
      const ply = Math.round((x / rect.width) * this.maxPly());
      this.onSeek(Math.max(0, Math.min(this.maxPly(), ply)));
    });
    const ro = new ResizeObserver(() => this.draw());
    ro.observe(this.canvas);
  }

  setSeekHandler(handler: (ply: number) => void): void {
    this.onSeek = handler;
  }

  private maxPly(): number {
    return this.points.length > 0 ? this.points[this.points.length - 1].ply : 0;
  }

  update(points: GraphPoint[], currentPly: number): void {
    this.points = points;
    this.currentPly = currentPly;
    cancelAnimationFrame(this.raf);
    this.raf = requestAnimationFrame(() => this.draw());
  }

  hasData(): boolean {
    return this.points.length > 0;
  }

  private draw(): void {
    const { canvas, ctx } = this;
    const dpr = window.devicePixelRatio || 1;
    const width = Math.max(1, Math.floor(canvas.clientWidth * dpr));
    const height = Math.max(1, Math.floor(canvas.clientHeight * dpr));
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    const styles = getComputedStyle(document.documentElement);
    const line = styles.getPropertyValue('--graph-line').trim() || '#81b64c';
    const fill = styles.getPropertyValue('--graph-fill').trim() || 'rgba(213,169,78,0.14)';
    const base = styles.getPropertyValue('--graph-base').trim() || '#37332a';

    ctx.clearRect(0, 0, width, height);
    // Balance baseline at 50%.
    ctx.strokeStyle = base;
    ctx.lineWidth = 1 * dpr;
    ctx.beginPath();
    ctx.moveTo(0, height / 2);
    ctx.lineTo(width, height / 2);
    ctx.stroke();
    if (this.points.length === 0) return;

    const maxPly = Math.max(this.maxPly(), 1);
    const xFor = (ply: number) => (ply / maxPly) * (width - 8 * dpr) + 4 * dpr;
    const yFor = (win: number) => height - win * (height - 10 * dpr) - 5 * dpr;

    ctx.beginPath();
    ctx.moveTo(xFor(this.points[0].ply), yFor(this.points[0].win));
    for (const point of this.points.slice(1)) {
      ctx.lineTo(xFor(point.ply), yFor(point.win));
    }
    ctx.strokeStyle = line;
    ctx.lineWidth = 1.6 * dpr;
    ctx.stroke();

    ctx.lineTo(xFor(this.points[this.points.length - 1].ply), height);
    ctx.lineTo(xFor(this.points[0].ply), height);
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();

    // Current position marker.
    const cx = xFor(this.currentPly);
    ctx.strokeStyle = base;
    ctx.lineWidth = 1 * dpr;
    ctx.beginPath();
    ctx.moveTo(cx, 0);
    ctx.lineTo(cx, height);
    ctx.stroke();
    const current = this.points.find(p => p.ply === this.currentPly);
    if (current) {
      ctx.beginPath();
      ctx.arc(cx, yFor(current.win), 3.2 * dpr, 0, Math.PI * 2);
      ctx.fillStyle = line;
      ctx.fill();
    }
  }
}
