import { pieceSprite } from './sprite';

export interface BroadcastBridge {
  openGame: (pgn: string, label: string, opts?: { silent?: boolean }) => void;
  currentFen: () => string;
  notify: (message: string) => void;
}

type BroadcastPhase = 'live' | 'upcoming' | 'finished';

interface BroadcastRoundInfo {
  id: string;
  name: string;
  slug: string;
  startsAt?: number;
  finishedAt?: number;
  finished?: boolean;
  ongoing?: boolean;
  url?: string;
}

interface BroadcastTourInfo {
  format?: string;
  tc?: string;
  fideTC?: string;
  location?: string;
  timeZone?: string;
  players?: string;
  website?: string;
  standings?: string;
}

interface BroadcastTour {
  id: string;
  name: string;
  slug: string;
  description?: string;
  createdAt?: number;
  url?: string;
  tier?: number;
  dates?: [number, number] | number[];
  image?: string;
  group?: string;
  info?: BroadcastTourInfo;
}

interface BroadcastEvent {
  tour: BroadcastTour;
  rounds: BroadcastRoundInfo[];
  defaultRoundId?: string;
  group?: string;
}

interface BroadcastEventView extends BroadcastEvent {
  round: BroadcastRoundInfo;
  phase: BroadcastPhase;
  searchText: string;
}

interface RoundPlayerMeta {
  name?: string;
  title?: string;
  rating?: number;
  fed?: string;
  clock?: number; // kept in the API's time unit; converted to milliseconds for display
}

interface RoundGameMeta {
  id: string;
  name?: string;
  fen?: string;
  lastMove?: string;
  check?: string;
  status?: string;
  thinkTime?: number;
  players?: Array<RoundPlayerMeta | undefined>;
}

interface RoundMetaResponse {
  round?: BroadcastRoundInfo & { url?: string };
  tour?: BroadcastTour;
  games?: RoundGameMeta[];
}

interface LiveBoardGame {
  id: string;
  boardNumber: number;
  white: Required<Pick<RoundPlayerMeta, 'name'>> & RoundPlayerMeta;
  black: Required<Pick<RoundPlayerMeta, 'name'>> & RoundPlayerMeta;
  fen: string;
  turn: 'w' | 'b';
  fullmove: number;
  lastMove: [string, string] | null;
  status: string;
  finished: boolean;
  check: boolean;
  clockBase: { whiteMs: number | null; blackMs: number | null; active: 'w' | 'b'; updatedAt: number } | null;
  thinkTime?: number;
}

interface FollowState {
  roundId: string;
  gameId: string;
  label: string;
  lastFen: string;
  lastMove: string | null;
  active: boolean;
}

const LIST_ENDPOINT = 'https://lichess.org/api/broadcast?nb=50';
const ROUND_META = (roundId: string) => `https://lichess.org/api/broadcast/-/-/${encodeURIComponent(roundId)}`;
const ROUND_PGN = (roundId: string) => `https://lichess.org/api/broadcast/round/${encodeURIComponent(roundId)}.pgn`;
const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

const $ = <T extends HTMLElement>(selector: string): T => {
  const el = document.querySelector<T>(selector);
  if (!el) throw new Error(`Missing element: ${selector}`);
  return el;
};

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function normalizeSpace(value?: string): string {
  return (value ?? '').trim().replace(/\s+/g, ' ');
}

function normalizeNameKey(value?: string): string {
  return normalizeSpace(value).toLowerCase();
}

function safeFen(input?: string): { fen: string; turn: 'w' | 'b'; fullmove: number } {
  const fallback = { fen: START_FEN, turn: 'w' as const, fullmove: 1 };
  if (!input) return fallback;
  const parts = input.trim().split(/\s+/);
  const ranks = (parts[0] ?? '').split('/');
  if (ranks.length !== 8) return fallback;
  for (const rank of ranks) {
    let files = 0;
    for (const char of rank) {
      if (/^[1-8]$/.test(char)) files += Number(char);
      else if (/^[pnbrqkPNBRQK]$/.test(char)) files += 1;
      else return fallback;
    }
    if (files !== 8) return fallback;
  }
  const turn = parts[1] === 'b' ? 'b' : 'w';
  const fullmove = Math.max(1, Number.parseInt(parts[5] ?? '1', 10) || 1);
  return { fen: input.trim(), turn, fullmove };
}

function phaseForRound(round: BroadcastRoundInfo, now: number): BroadcastPhase {
  if (round.finished || round.finishedAt) return 'finished';
  if (round.ongoing) return 'live';
  if (round.startsAt) {
    if (round.startsAt > now) return 'upcoming';
    // Rounds can last for many hours; keep the two-day grace so a still-running
    // classical round is not hidden from the live filter.
    if (now - round.startsAt < 48 * 60 * 60 * 1000) return 'live';
  }
  return 'upcoming';
}

function pickDisplayRound(event: BroadcastEvent, now: number): BroadcastRoundInfo {
  const rounds = event.rounds ?? [];
  const explicit = event.defaultRoundId ? rounds.find(round => round.id === event.defaultRoundId) : undefined;
  const live = rounds.find(round => phaseForRound(round, now) === 'live');
  const upcoming = rounds
    .filter(round => phaseForRound(round, now) === 'upcoming')
    .sort((a, b) => (a.startsAt ?? 0) - (b.startsAt ?? 0))[0];
  const recent = rounds
    .filter(round => phaseForRound(round, now) === 'finished')
    .sort((a, b) => (b.finishedAt ?? b.startsAt ?? 0) - (a.finishedAt ?? a.startsAt ?? 0))[0];
  return explicit ?? live ?? upcoming ?? recent ?? rounds[0] ?? { id: event.tour.id, name: 'Round', slug: '' };
}

function eventSearchText(event: BroadcastEventView): string {
  const info = event.tour.info;
  return [
    event.tour.name,
    event.tour.group,
    event.tour.description,
    info?.location,
    info?.players,
    info?.format,
    info?.tc,
    ...event.rounds.map(round => round.name),
  ]
    .map(normalizeNameKey)
    .filter(Boolean)
    .join(' ');
}

function formatDayTime(value?: number): string {
  if (!value) return 'Date to be announced';
  return new Intl.DateTimeFormat(undefined, {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  }).format(new Date(value));
}

function formatRelativeStart(value?: number): string {
  if (!value) return '';
  const delta = value - Date.now();
  const abs = Math.abs(delta);
  const minutes = Math.round(abs / 60000);
  if (minutes < 1) return delta >= 0 ? 'starting now' : 'just started';
  if (minutes < 60) return delta >= 0 ? `in ${minutes} min` : `${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (hours < 48) return delta >= 0 ? `in ${hours}h ${rest}m` : `${hours}h ${rest}m ago`;
  const days = Math.floor(hours / 24);
  return delta >= 0 ? `in ${days}d` : `${days}d ago`;
}

function formatClock(ms: number | null): string {
  if (ms === null || Number.isNaN(ms)) return '--:--:--';
  const total = Math.max(0, Math.floor(ms / 1000));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = total % 60;
  return [hours, minutes, seconds].map(part => String(part).padStart(2, '0')).join(':');
}

// The broadcast metadata API reports clocks in small time units; keep the conversion
// in one place so the grid can tick locally between refreshes.
function clockToMs(value?: number): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? Math.max(0, value * 10) : null;
}

interface PgnGameInfo {
  eco?: string;
  opening?: string;
  evalCp?: number;
  evalText?: string;
  lastSan?: string;
  moveCount?: number;
}

function scoreWinPercent(cp: number): number {
  const probability = 1 / (1 + Math.exp(-0.00368208 * cp));
  return Math.min(98, Math.max(2, probability * 100));
}

function formatThinkTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return '';
  if (seconds < 60) return `${Math.round(seconds)}s`;
  const minutes = Math.floor(seconds / 60);
  const rem = Math.floor(seconds % 60);
  return `${minutes}m ${String(rem).padStart(2, '0')}s`;
}

function evalTokenToInfo(token: string): { evalCp: number; evalText: string } | null {
  const mate = token.match(/^#(-?\d+)$/);
  if (mate) {
    const n = Number.parseInt(mate[1], 10);
    const sign = n >= 0 ? 1 : -1;
    return { evalCp: sign * 100000, evalText: `M${Math.abs(n)}` };
  }
  const value = Number.parseFloat(token);
  if (!Number.isFinite(value)) return null;
  return { evalCp: Math.round(value * 100), evalText: `${value > 0 ? '+' : ''}${value.toFixed(2)}` };
}

function parseBroadcastPgnInfo(text: string, games: LiveBoardGame[]): Map<string, PgnGameInfo> {
  const info = new Map<string, PgnGameInfo>();
  for (const section of splitBroadcastPgn(text)) {
    const id = pgnSectionGameId(section);
    const game = games.find(candidate => (id && candidate.id === id) || pgnSectionMatches(section, candidate));
    if (!game) continue;
    const eco = pgnHeader(section, 'ECO') || undefined;
    const opening = pgnHeader(section, 'Opening') || undefined;
    const evals = [...section.matchAll(/\[%eval\s+([^\]\s]+)\]/g)]
      .map(match => evalTokenToInfo(match[1]))
      .filter((entry): entry is { evalCp: number; evalText: string } => entry !== null);
    const lastEval = evals.length ? evals[evals.length - 1] : undefined;
    const movetext = section.split(/\r?\n\r?\n/).slice(1).join('\n');
    const stripped = movetext.replace(/\{[^}]*\}/g, ' ').replace(/\$\d+/g, ' ').replace(/\([^)]*\)/g, ' ');
    const tokens = stripped.split(/\s+/).filter(token => token && !/^\d+\.+$/.test(token) && !/^(1-0|0-1|1\/2-1\/2|\*)$/.test(token));
    info.set(game.id, {
      eco,
      opening,
      evalCp: lastEval?.evalCp,
      evalText: lastEval?.evalText,
      lastSan: tokens.length ? tokens[tokens.length - 1] : undefined,
      moveCount: tokens.length ? Math.ceil(tokens.length / 2) : undefined,
    });
  }
  return info;
}

function parseLastMove(value?: string): [string, string] | null {
  if (!value || value.length < 4) return null;
  const from = value.slice(0, 2);
  const to = value.slice(2, 4);
  if (!/^[a-h][1-8]$/.test(from) || !/^[a-h][1-8]$/.test(to)) return null;
  return [from, to];
}

function parseClockFromFen(fen: string): { turn: 'w' | 'b'; fullmove: number } {
  const parsed = safeFen(fen);
  return { turn: parsed.turn, fullmove: parsed.fullmove };
}

function normalizePlayer(player: RoundPlayerMeta | undefined, fallbackName: string): LiveBoardGame['white'] {
  return {
    name: normalizeSpace(player?.name) || fallbackName,
    title: normalizeSpace(player?.title) || undefined,
    rating: typeof player?.rating === 'number' ? player.rating : undefined,
    fed: normalizeSpace(player?.fed).toUpperCase() || undefined,
    clock: typeof player?.clock === 'number' ? player.clock : undefined,
  };
}

function normalizeMetaGames(data: RoundMetaResponse): LiveBoardGame[] {
  const games = Array.isArray(data.games) ? data.games : [];
  return games.map((meta, index) => {
    const fenInfo = safeFen(meta.fen);
    const status = normalizeSpace(meta.status) || '*';
    const finished = status !== '*';
    const turnInfo = parseClockFromFen(fenInfo.fen);
    const whiteMeta = meta.players?.[0];
    const blackMeta = meta.players?.[1];
    const updatedAt = Date.now();
    return {
      id: meta.id || `${index + 1}`,
      boardNumber: index + 1,
      white: normalizePlayer(whiteMeta, 'White'),
      black: normalizePlayer(blackMeta, 'Black'),
      fen: fenInfo.fen,
      turn: turnInfo.turn,
      fullmove: turnInfo.fullmove,
      lastMove: parseLastMove(meta.lastMove),
      status,
      finished,
      check: normalizeSpace(meta.check) === '+' || normalizeSpace(meta.check) === '#',
      clockBase: {
        whiteMs: clockToMs(whiteMeta?.clock),
        blackMs: clockToMs(blackMeta?.clock),
        active: turnInfo.turn,
        updatedAt,
      },
      thinkTime: typeof meta.thinkTime === 'number' ? meta.thinkTime : undefined,
    };
  });
}

function squareColor(file: number, rank: number): 'light' | 'dark' {
  return (file + rank) % 2 === 0 ? 'dark' : 'light';
}

function fenSquares(fen: string): Array<{ piece?: { role: string; color: 'white' | 'black' } }> {
  const roles: Record<string, string> = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' };
  const boardPart = safeFen(fen).fen.split(' ')[0];
  const squares: Array<{ piece?: { role: string; color: 'white' | 'black' } }> = Array.from({ length: 64 }, () => ({}));
  const ranks = boardPart.split('/');
  for (let rankIndex = 0; rankIndex < 8; rankIndex += 1) {
    let file = 0;
    for (const char of ranks[rankIndex]) {
      if (/^\d$/.test(char)) {
        file += Number(char);
        continue;
      }
      const role = roles[char.toLowerCase()];
      if (role) {
        const color = char === char.toUpperCase() ? 'white' : 'black';
        squares[rankIndex * 8 + file] = { piece: { role, color } };
      }
      file += 1;
    }
  }
  return squares;
}

function splitBroadcastPgn(text: string): string[] {
  return text
    .split(/\r?\n\r?\n(?=\[(?:Event|White|Site|GameURL)\s)/g)
    .map(chunk => chunk.trim())
    .filter(chunk => chunk.startsWith('['));
}

function pgnHeader(section: string, key: string): string | undefined {
  const match = section.match(new RegExp(`^\\[${key}\\s+"([^"]*)"\\]$`, 'im'));
  return match?.[1];
}

function pgnSectionGameId(section: string): string | undefined {
  const raw = pgnHeader(section, 'GameURL') || pgnHeader(section, 'Site') || '';
  const matches = [...raw.matchAll(/\/([A-Za-z0-9]{8})(?=[/?#]|$)/g)];
  return matches.length ? matches[matches.length - 1][1] : undefined;
}

function pgnSectionMatches(section: string, game: LiveBoardGame): boolean {
  const id = pgnSectionGameId(section);
  if (id && id === game.id) return true;
  const board = pgnHeader(section, 'Board');
  if (board && Number.parseInt(board, 10) === game.boardNumber) return true;
  const white = normalizeNameKey(pgnHeader(section, 'White'));
  const black = normalizeNameKey(pgnHeader(section, 'Black'));
  return !!white && !!black && white === normalizeNameKey(game.white.name) && black === normalizeNameKey(game.black.name);
}

function selectedPgnSection(text: string, game: LiveBoardGame): string {
  const sections = splitBroadcastPgn(text);
  const match = sections.find(section => pgnSectionMatches(section, game));
  if (!match) throw new Error('Could not find that game in the PGN feed.');
  return match;
}

class BroadcastsArena {
  private bridge: BroadcastBridge;
  private events: BroadcastEventView[] = [];
  private listLoadedAt = 0;
  private listAbort: AbortController | null = null;
  private roundAbort: AbortController | null = null;
  private listTimer: number | null = null;
  private roundTimer: number | null = null;
  private currentRoundId: string | null = null;
  private currentTour: BroadcastTour | null = null;
  private currentRound: BroadcastRoundInfo | null = null;
  private games: LiveBoardGame[] = [];
  private filter: 'all' | BroadcastPhase = 'all';
  private roundFilter: 'all' | 'live' | 'finished' = 'all';
  private pgnInfo = new Map<string, PgnGameInfo>();
  private pgnInfoFetchedAt = 0;
  private query = '';
  private follow: FollowState | null = null;
  private lastFollowNoticeAt = 0;

  constructor(bridge: BroadcastBridge) {
    this.bridge = bridge;
    this.bind();
    this.routeFromHash();
  }

  private bind(): void {
    $('#broadcasts-open').addEventListener('click', () => {
      window.location.hash = 'broadcasts';
      this.showScreen();
      void this.refreshList(false);
    });
    $('#broadcasts-close').addEventListener('click', () => this.closeScreen());
    $('#broadcasts-new-window').addEventListener('click', () => {
      const url = `${window.location.origin}${window.location.pathname}${window.location.search}#broadcasts`;
      window.open(url, 'fianchetto-broadcasts', 'noopener');
    });
    $('#broadcasts-refresh').addEventListener('click', () => {
      if (this.currentRoundId && !$('#broadcasts-round-view').hidden) void this.refreshRound(true);
      else void this.refreshList(true);
    });
    $('#broadcasts-back-to-list').addEventListener('click', () => {
      window.location.hash = 'broadcasts';
      this.showList();
    });
    $('#broadcasts-search').addEventListener('input', event => {
      this.query = normalizeNameKey((event.target as HTMLInputElement).value);
      this.renderEventList();
    });
    for (const button of Array.from(document.querySelectorAll<HTMLButtonElement>('.broadcasts-filter-row [data-filter]'))) {
      button.addEventListener('click', () => {
        this.filter = (button.dataset.filter ?? 'all') as typeof this.filter;
        for (const sibling of Array.from(document.querySelectorAll<HTMLButtonElement>('.broadcasts-filter-row [data-filter]'))) {
          const active = sibling === button;
          sibling.classList.toggle('is-active', active);
          sibling.setAttribute('aria-pressed', String(active));
        }
        this.renderEventList();
      });
    }
    for (const button of Array.from(document.querySelectorAll<HTMLButtonElement>('[data-round-filter]'))) {
      button.addEventListener('click', () => {
        const next = (button.dataset.roundFilter ?? 'all') as typeof this.roundFilter;
        this.roundFilter = next === 'live' || next === 'finished' ? next : 'all';
        for (const sibling of Array.from(document.querySelectorAll<HTMLButtonElement>('[data-round-filter]'))) {
          const active = sibling === button;
          sibling.classList.toggle('is-active', active);
          sibling.setAttribute('aria-pressed', String(active));
        }
        this.renderGames();
      });
    }
    $('#games-grid').addEventListener('click', event => {
      const target = event.target as HTMLElement | null;
      const card = target?.closest<HTMLElement>('[data-game-id]');
      if (!card) return;
      const gameId = card.dataset.gameId;
      if (!gameId) return;
      if (target instanceof HTMLElement && target.closest('[data-action="analyse"]')) {
        void this.loadGameToBoard(gameId, { follow: this.isLiveGame(gameId), silent: false });
      } else if (target instanceof HTMLElement && target.closest('[data-action="copy-pgn"]')) {
        void this.copyGamePgn(gameId);
      }
    });
    $('#round-load-first').addEventListener('click', () => {
      const live = this.games.find(game => !game.finished) ?? this.games[0];
      if (live) void this.loadGameToBoard(live.id, { follow: !live.finished, silent: false });
    });
    $('#round-stop-follow').addEventListener('click', () => this.stopFollow(true));
    window.addEventListener('hashchange', () => this.routeFromHash());
    window.addEventListener('keydown', event => {
      if (event.key !== 'Escape' || $('#broadcasts-screen').hidden) return;
      event.preventDefault();
      this.closeScreen();
    });
    window.setInterval(() => this.tickClocks(), 1000);
  }

  private routeFromHash(): void {
    const hash = window.location.hash;
    if (hash === '#broadcasts') {
      this.showScreen();
      if (!this.events.length || Date.now() - this.listLoadedAt > 60_000) void this.refreshList(false);
      else this.showList();
      return;
    }
    const roundMatch = hash.match(/^#broadcasts\/round\/([A-Za-z0-9_-]{6,})$/);
    if (roundMatch) {
      this.showScreen();
      this.openRound(roundMatch[1], false);
      return;
    }
    if (!hash.startsWith('#broadcasts')) this.hideScreen();
  }

  private showScreen(): void {
    const screen = $('#broadcasts-screen');
    screen.hidden = false;
    document.body.classList.add('broadcasts-open');
    window.setTimeout(() => $('#broadcasts-close').focus(), 0);
  }

  private hideScreen(): void {
    $('#broadcasts-screen').hidden = true;
    document.body.classList.remove('broadcasts-open');
    this.updatePolling();
    const opener = document.getElementById('broadcasts-open') as HTMLButtonElement | null;
    opener?.focus();
  }

  private closeScreen(): void {
    if (window.location.hash.startsWith('#broadcasts')) {
      window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}`);
    }
    this.hideScreen();
  }

  private showList(): void {
    this.currentRoundId = null;
    this.currentTour = null;
    this.currentRound = null;
    this.games = [];
    $('#broadcasts-list-view').hidden = false;
    $('#broadcasts-round-view').hidden = true;
    $('#broadcasts-title').textContent = 'Live broadcasts';
    $('#broadcasts-subtitle').textContent = 'Follow real games, clocks and boards in one place.';
    this.updatePolling();
  }

  private showRoundShell(): void {
    $('#broadcasts-list-view').hidden = true;
    $('#broadcasts-round-view').hidden = false;
  }

  private async refreshList(force: boolean): Promise<void> {
    if (this.listAbort) this.listAbort.abort();
    const abort = new AbortController();
    this.listAbort = abort;
    const status = $('#broadcasts-status');
    if (force || !this.events.length) status.textContent = 'Loading broadcasts…';
    if (!this.events.length) this.renderSkeletons();
    try {
      const res = await fetch(LIST_ENDPOINT, { signal: abort.signal, headers: { Accept: 'application/x-ndjson' } });
      if (!res.ok || !res.body) throw new Error(`Broadcast list failed (${res.status})`);
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      const events: BroadcastEventView[] = [];
      const now = Date.now();
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() ?? '';
        for (const line of lines) {
          const trimmed = line.trim();
          if (!trimmed) continue;
          try {
            const obj = JSON.parse(line) as BroadcastEvent;
            if (!obj.tour?.id || !Array.isArray(obj.rounds)) continue;
            const round = pickDisplayRound(obj, now);
            const view: BroadcastEventView = { ...obj, round, phase: phaseForRound(round, now), searchText: '' };
            view.searchText = eventSearchText(view);
            events.push(view);
          } catch {
            // Skip a malformed NDJSON row instead of killing the whole list.
          }
        }
      }
      if (abort.signal.aborted) return;
      const phaseRank: Record<BroadcastPhase, number> = { live: 0, upcoming: 1, finished: 2 };
      events.sort((a, b) => {
        const phaseDelta = phaseRank[a.phase] - phaseRank[b.phase];
        if (phaseDelta !== 0) return phaseDelta;
        if (a.phase === 'upcoming') return (a.round.startsAt ?? 0) - (b.round.startsAt ?? 0);
        if (a.phase === 'finished') return (b.round.finishedAt ?? b.round.startsAt ?? 0) - (a.round.finishedAt ?? a.round.startsAt ?? 0);
        return (b.tour.tier ?? 0) - (a.tour.tier ?? 0) || (a.round.startsAt ?? 0) - (b.round.startsAt ?? 0);
      });
      this.events = events;
      this.listLoadedAt = Date.now();
      const liveCount = events.filter(event => event.phase === 'live').length;
      status.textContent = `${events.length} broadcasts loaded · ${liveCount} live now.`;
      this.renderEventList();
    } catch (error) {
      if (abort.signal.aborted) return;
      console.warn('broadcast list failed', error);
      status.textContent = 'Broadcasts could not be loaded. Check your connection and reload.';
      if (!this.events.length) $('#broadcasts-grid').innerHTML = `<div class="broadcasts-empty"><h3>Nothing to show yet</h3><p>The broadcast feed did not answer. Your analysis board is unaffected.</p><button type="button" class="btn btn-primary" id="broadcasts-retry">Try again</button></div>`;
      $('#broadcasts-retry')?.addEventListener('click', () => void this.refreshList(true));
    }
  }

  private renderSkeletons(): void {
    $('#broadcasts-grid').innerHTML = Array.from({ length: 8 }, () => '<div class="broadcast-card skeleton"><div class="skeleton-art"></div><div class="skeleton-line w70"></div><div class="skeleton-line w90"></div><div class="skeleton-line w50"></div></div>').join('');
  }

  private filteredEvents(): BroadcastEventView[] {
    const now = Date.now();
    return this.events
      .map(event => ({ ...event, phase: phaseForRound(event.round, now) }))
      .filter(event => (this.filter === 'all' || event.phase === this.filter) && (!this.query || event.searchText.includes(this.query)));
  }

  private renderEventList(): void {
    const grid = $('#broadcasts-grid');
    const events = this.filteredEvents();
    if (!events.length) {
      grid.innerHTML = `<div class="broadcasts-empty"><h3>No broadcasts match</h3><p>Try a different search or clear the filter.</p></div>`;
      return;
    }
    grid.innerHTML = events.map(event => this.eventCardHtml(event)).join('');
    for (const card of Array.from(grid.querySelectorAll<HTMLElement>('[data-round-id]'))) {
      const roundId = card.dataset.roundId;
      if (!roundId) continue;
      const activate = () => {
        window.location.hash = `broadcasts/round/${roundId}`;
        this.openRound(roundId, true);
      };
      card.addEventListener('click', activate);
      card.addEventListener('keydown', event => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          activate();
        }
      });
    }
  }

  private eventCardHtml(event: BroadcastEventView): string {
    const tour = event.tour;
    const info = tour.info;
    const phaseLabel = event.phase === 'live' ? 'Live now' : event.phase === 'upcoming' ? formatRelativeStart(event.round.startsAt) || 'Upcoming' : 'Recent';
    const dateLabel = event.phase === 'finished' ? formatDayTime(event.round.finishedAt ?? event.round.startsAt) : formatDayTime(event.round.startsAt);
    const tier = typeof tour.tier === 'number' ? `Tier ${tour.tier}` : 'Broadcast';
    const location = normalizeSpace(info?.location);
    const players = normalizeSpace(info?.players);
    const tc = normalizeSpace(info?.tc);
    const image = tour.image ? `<div class="broadcast-art"><img src="${escapeHtml(tour.image)}" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.closest('.broadcast-art')?.remove(); this.closest('.broadcast-card')?.classList.add('no-art')"></div>` : '';
    const noArt = tour.image ? '' : ' no-art';
    return `
      <article class="broadcast-card phase-${event.phase}${noArt}" data-round-id="${escapeHtml(event.round.id)}" role="button" tabindex="0" aria-label="Open ${escapeHtml(tour.name)} — ${escapeHtml(event.round.name)}">
        ${image}
        <div class="broadcast-card-body">
          <div class="broadcast-card-top"><span class="status-chip ${event.phase}">${escapeHtml(phaseLabel)}</span><span class="broadcast-tier">${escapeHtml(tier)}</span></div>
          <h3>${escapeHtml(tour.name)}</h3>
          <p class="broadcast-subline">${escapeHtml(event.round.name)}${location ? ` · ${escapeHtml(location)}` : ''}</p>
          ${players ? `<p class="broadcast-players">${escapeHtml(players)}</p>` : ''}
          <div class="broadcast-card-foot"><span>${escapeHtml(dateLabel)}</span><span>${escapeHtml(tc || `${event.rounds.length} rounds`)}</span></div>
        </div>
      </article>`;
  }

  private openRound(roundId: string, push: boolean): void {
    if (push && window.location.hash !== `#broadcasts/round/${roundId}`) {
      window.location.hash = `broadcasts/round/${roundId}`;
    }
    this.showScreen();
    this.showRoundShell();
    this.currentRoundId = roundId;
    this.roundFilter = 'all';
    this.pgnInfo = new Map();
    this.pgnInfoFetchedAt = 0;
    this.games = [];
    $('#broadcasts-title').textContent = 'Broadcast round';
    $('#broadcasts-subtitle').textContent = 'Live clocks, boards and one-click analysis.';
    $('#round-crumb-tour').textContent = 'Loading…';
    $('#round-title').textContent = 'Loading round…';
    $('#round-meta').textContent = '';
    $('#round-tier').textContent = 'Tournament coverage';
    $('#round-chips').innerHTML = '';
    $('#round-status').textContent = 'Loading boards and clocks…';
    $('#games-grid').innerHTML = Array.from({ length: 8 }, () => '<div class="game-card skeleton"><div class="skeleton-board"></div><div class="skeleton-line w80"></div><div class="skeleton-line w60"></div></div>').join('');
    void this.refreshRound(true);
    void this.maybeRefreshPgnInfo(true);
    this.updatePolling();
  }

  private async refreshRound(force: boolean): Promise<void> {
    const roundId = this.currentRoundId;
    if (!roundId) return;
    if (this.roundAbort) this.roundAbort.abort();
    const abort = new AbortController();
    this.roundAbort = abort;
    const status = $('#round-status');
    if (force) status.textContent = 'Syncing boards…';
    try {
      const res = await fetch(ROUND_META(roundId), { signal: abort.signal, headers: { Accept: 'application/json' } });
      if (!res.ok) throw new Error(`Round sync failed (${res.status})`);
      const data = (await res.json()) as RoundMetaResponse;
      if (abort.signal.aborted || this.currentRoundId !== roundId) return;
      this.currentTour = data.tour ?? null;
      this.currentRound = data.round ?? { id: roundId, name: 'Round', slug: '' };
      this.games = normalizeMetaGames(data);
      this.renderRoundHeader();
      this.renderGames();
      status.textContent = this.games.length ? `${this.games.length} boards · updated ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}` : 'No games are published for this round yet.';
      void this.maybeRefreshPgnInfo(false);
      await this.maybeFollow();
      this.updatePolling();
    } catch (error) {
      if (abort.signal.aborted) return;
      console.warn('round sync failed', error);
      status.textContent = 'This round could not be synced. The analysis board is unaffected.';
    }
  }

  private renderRoundHeader(): void {
    const tour = this.currentTour;
    const round = this.currentRound;
    if (!round) return;
    $('#broadcasts-title').textContent = 'Broadcast round';
    $('#round-crumb-tour').textContent = tour?.name ?? 'Tournament';
    $('#round-title').textContent = `${round.name || 'Round'}${tour?.name ? ` · ${tour.name}` : ''}`;
    const info = tour?.info;
    const bits = [normalizeSpace(info?.location), formatDayTime(round.startsAt), normalizeSpace(info?.tc)].filter(Boolean);
    $('#round-meta').textContent = bits.join(' · ');
    $('#round-tier').textContent = typeof tour?.tier === 'number' ? `Tier ${tour.tier} broadcast` : 'Tournament broadcast';
    const liveCount = this.games.filter(game => !game.finished).length;
    const finishedCount = this.games.length - liveCount;
    const phase = liveCount > 0 ? 'live' : this.games.length && finishedCount === this.games.length ? 'finished' : phaseForRound(round, Date.now());
    $('#round-chips').innerHTML = [
      `<span class="status-chip ${phase}">${phase === 'live' ? 'Live' : phase === 'finished' ? 'Finished' : 'Upcoming'}</span>`,
      `<span class="meta-chip">${this.games.length || 0} boards</span>`,
      liveCount ? `<span class="meta-chip">${liveCount} ongoing</span>` : '',
      normalizeSpace(info?.format) ? `<span class="meta-chip">${escapeHtml(normalizeSpace(info?.format))}</span>` : '',
    ].filter(Boolean).join('');
    const link = $<HTMLAnchorElement>('#round-source-link');
    link.href = round.url || tour?.url || 'https://lichess.org/broadcast';
    ($('#round-load-first') as HTMLButtonElement).disabled = this.games.length === 0;
  }

  private filteredRoundGames(): LiveBoardGame[] {
    if (this.roundFilter === 'live') return this.games.filter(game => !game.finished);
    if (this.roundFilter === 'finished') return this.games.filter(game => game.finished);
    return this.games;
  }

  private syncRoundFilterCounts(): void {
    const live = this.games.filter(game => !game.finished).length;
    const finished = this.games.length - live;
    const allEl = document.getElementById('round-filter-all');
    const liveEl = document.getElementById('round-filter-live');
    const finishedEl = document.getElementById('round-filter-finished');
    if (allEl) allEl.textContent = String(this.games.length);
    if (liveEl) liveEl.textContent = String(live);
    if (finishedEl) finishedEl.textContent = String(finished);
  }

  private renderGames(): void {
    const grid = $('#games-grid');
    this.syncRoundFilterCounts();
    if (!this.games.length) {
      grid.innerHTML = '<div class="broadcasts-empty"><h3>No boards yet</h3><p>This round has no published games. When the arbiter or feed publishes them, they will appear here automatically.</p></div>';
      return;
    }
    const visible = this.filteredRoundGames();
    if (!visible.length) {
      grid.innerHTML = '<div class="broadcasts-empty"><h3>No boards match</h3><p>Switch the filter to see the other boards in this round.</p></div>';
      return;
    }
    grid.innerHTML = visible.map(game => this.gameCardHtml(game)).join('');
  }

  private gameCardHtml(game: LiveBoardGame): string {
    const whiteTurn = game.turn === 'w' && !game.finished;
    const blackTurn = game.turn === 'b' && !game.finished;
    const result = game.finished ? game.status : '';
    const info = this.pgnInfo.get(game.id);
    const moveCount = info?.moveCount ?? game.fullmove;
    const turnName = game.turn === 'w' ? 'White' : 'Black';
    const moveLabel = game.finished ? result : `Move ${moveCount} · ${turnName}`;
    const evalCp = info?.evalCp;
    const whitePercent = evalCp === undefined ? 50 : scoreWinPercent(evalCp);
    const evalTitle = evalCp === undefined
      ? 'No evaluation published in the feed yet'
      : `Evaluation ${info?.evalText ?? ''} — from White's perspective`;
    const evalClass = evalCp === undefined ? 'is-unknown' : evalCp >= 0 ? 'white-better' : 'black-better';
    const evalText = info?.evalText ?? '–';
    const evalTextClass = evalCp === undefined ? '' : evalCp >= 0 ? 'positive' : 'negative';
    const lastSan = info?.lastSan ?? (game.lastMove ? game.lastMove.join('') : '—');
    const openingTitle = info?.opening ? `${info.eco ? `${info.eco} · ` : ''}${info.opening}` : '';
    const think = !game.finished && typeof game.thinkTime === 'number' ? formatThinkTime(game.thinkTime) : '';
    return `
      <article class="game-card ${game.finished ? 'is-finished' : ''}" data-game-id="${escapeHtml(game.id)}" aria-label="Board ${game.boardNumber}: ${escapeHtml(game.white.name)} versus ${escapeHtml(game.black.name)}">
        <div class="game-card-head"><span class="board-chip">Board ${game.boardNumber}</span><span class="game-status ${game.finished ? 'finished' : 'live'}" title="${game.finished ? 'Final result' : `${turnName} to move`}">${escapeHtml(moveLabel)}</span>${game.check ? '<span class="check-chip">Check</span>' : ''}${info?.eco ? `<span class="eco-chip" title="${escapeHtml(openingTitle)}">${escapeHtml(info.eco)}</span>` : ''}</div>
        ${this.playerLineHtml(game, 'b', blackTurn)}
        <div class="mini-board-row">
          <div class="mini-eval ${evalClass}" role="meter" aria-label="${escapeHtml(evalTitle)}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(whitePercent)}" title="${escapeHtml(evalTitle)}">
            <span class="mini-eval-side mini-eval-black" style="height:${100 - whitePercent}%"></span>
            <span class="mini-eval-side mini-eval-white" style="height:${whitePercent}%"></span>
          </div>
          <div class="mini-board" role="img" aria-label="Position${info?.moveCount ? ` after move ${info.moveCount}` : ''}">${this.miniBoardHtml(game)}</div>
        </div>
        ${this.playerLineHtml(game, 'w', whiteTurn)}
        <div class="mini-meta">
          <span class="mini-last" title="Last move${openingTitle ? ` · ${escapeHtml(openingTitle)}` : ''}">${escapeHtml(lastSan)}</span>
          ${openingTitle ? `<span class="mini-open" title="${escapeHtml(openingTitle)}">${escapeHtml(openingTitle)}</span>` : ''}
          <span class="mini-spacer"></span>
          ${think ? `<span class="mini-think" title="Time spent on the last move">think ${escapeHtml(think)}</span>` : ''}
          <span class="mini-eval-text ${evalTextClass}" title="${escapeHtml(evalTitle)}">${escapeHtml(evalText)}</span>
        </div>
        <div class="game-card-foot"><button type="button" class="btn btn-primary btn-small" data-action="analyse">${game.finished ? 'Analyse game' : 'Watch live'}</button><button type="button" class="btn btn-ghost btn-small" data-action="copy-pgn">Copy PGN</button>${result ? `<span class="game-result">${escapeHtml(result)}</span>` : ''}</div>
      </article>`;
  }

  private playerLineHtml(game: LiveBoardGame, color: 'w' | 'b', active: boolean): string {
    const player = color === 'w' ? game.white : game.black;
    const title = player.title ? `<span class="player-title">${escapeHtml(player.title)}</span>` : '';
    const fed = normalizeSpace(player.fed).toUpperCase();
    const flagHtml = fed ? `<span class="player-flag" title="Federation ${escapeHtml(fed)}">${escapeHtml(fed)}</span>` : '';
    const rating = typeof player.rating === 'number' ? `<span class="player-rating">${player.rating}</span>` : '';
    const clock = this.clockText(game, color, Date.now());
    return `
      <div class="player-line ${color === 'w' ? 'is-white' : 'is-black'} ${active ? 'is-turn' : ''}">
        ${title}${flagHtml}<span class="player-name" title="${escapeHtml(player.name)}">${escapeHtml(player.name)}</span>${rating}<span class="player-clock" data-color="${color}">${escapeHtml(clock)}</span>
      </div>`;
  }

  private miniBoardHtml(game: LiveBoardGame): string {
    const squares = fenSquares(game.fen);
    const last = game.lastMove;
    const files = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
    let html = '';
    for (let displayRank = 0; displayRank < 8; displayRank += 1) {
      const boardRank = 7 - displayRank;
      const fenRank = 7 - boardRank; // fenSquares() is indexed from rank 8 down to rank 1
      for (let file = 0; file < 8; file += 1) {
        const squareName = `${files[file]}${boardRank + 1}`;
        const index = fenRank * 8 + file;
        const cell = squares[index];
        const isLast = last ? last.includes(squareName) : false;
        const classes = ['mini-square', squareColor(file, boardRank), isLast ? 'is-last' : ''].filter(Boolean).join(' ');
        const piece = cell.piece ? pieceSprite(cell.piece.role, cell.piece.color, 30).outerHTML : '';
        html += `<div class="${classes}" data-square="${squareName}">${piece}</div>`;
      }
    }
    return html;
  }

  private clockText(game: LiveBoardGame, color: 'w' | 'b', now: number): string {
    const base = game.clockBase;
    if (!base) return '--:--:--';
    const initial = color === 'w' ? base.whiteMs : base.blackMs;
    if (initial === null) return '--:--:--';
    if (game.finished || base.active !== color) return formatClock(initial);
    return formatClock(Math.max(0, initial - (now - base.updatedAt)));
  }

  private tickClocks(): void {
    if ($('#broadcasts-screen').hidden || $('#broadcasts-round-view').hidden) return;
    const now = Date.now();
    for (const line of Array.from(document.querySelectorAll<HTMLElement>('.player-clock'))) {
      const card = line.closest<HTMLElement>('[data-game-id]');
      const game = card ? this.games.find(candidate => candidate.id === card.dataset.gameId) : undefined;
      if (!game) continue;
      const color = line.dataset.color === 'b' ? 'b' : 'w';
      const text = this.clockText(game, color, now);
      line.textContent = text;
      const ms = color === 'w' ? game.clockBase?.whiteMs : game.clockBase?.blackMs;
      line.classList.toggle('is-low', typeof ms === 'number' && ms <= 20_000 && !game.finished);
    }
  }

  private isLiveGame(gameId: string): boolean {
    const game = this.games.find(candidate => candidate.id === gameId);
    return !!game && !game.finished;
  }

  private async maybeRefreshPgnInfo(force: boolean): Promise<void> {
    const roundId = this.currentRoundId;
    if (!roundId) return;
    const now = Date.now();
    if (!force && now - this.pgnInfoFetchedAt < 30_000) return;
    this.pgnInfoFetchedAt = now;
    try {
      const text = await this.fetchRoundPgn(roundId);
      this.pgnInfo = parseBroadcastPgnInfo(text, this.games);
      if (this.currentRoundId === roundId) this.renderGames();
    } catch (error) {
      console.warn('broadcast PGN info refresh failed', error);
    }
  }

  private async fetchRoundPgn(roundId: string): Promise<string> {
    const res = await fetch(ROUND_PGN(roundId), { headers: { Accept: 'application/x-chess-pgn' } });
    if (!res.ok) throw new Error(`PGN feed failed (${res.status})`);
    return res.text();
  }

  private async loadGameToBoard(gameId: string, options: { follow: boolean; silent: boolean }): Promise<boolean> {
    const roundId = this.currentRoundId;
    const game = this.games.find(candidate => candidate.id === gameId);
    if (!roundId || !game) return false;
    try {
      const text = await this.fetchRoundPgn(roundId);
      const section = selectedPgnSection(text, game);
      const label = `${game.white.name} vs ${game.black.name}`;
      this.bridge.openGame(section, label, { silent: options.silent });
      if (!options.silent) this.closeScreen();
      if (options.follow && !game.finished) {
        this.follow = { roundId, gameId, label, lastFen: game.fen, lastMove: game.lastMove?.join('') ?? null, active: true };
        this.showFollowBar(label);
      } else {
        this.stopFollow(false);
      }
      this.updatePolling();
      return true;
    } catch (error) {
      console.warn('could not load broadcast game', error);
      this.bridge.notify('Could not load that game from the PGN feed.');
      return false;
    }
  }

  private async copyGamePgn(gameId: string): Promise<void> {
    const roundId = this.currentRoundId;
    const game = this.games.find(candidate => candidate.id === gameId);
    if (!roundId || !game) return;
    try {
      const text = await this.fetchRoundPgn(roundId);
      const section = selectedPgnSection(text, game);
      await navigator.clipboard.writeText(section);
      this.bridge.notify('Game PGN copied');
    } catch {
      this.bridge.notify('Copy failed, the browser blocked the clipboard');
    }
  }

  private async maybeFollow(): Promise<void> {
    const follow = this.follow;
    if (!follow?.active) return;
    if (follow.roundId !== this.currentRoundId) return;
    const game = this.games.find(candidate => candidate.id === follow.gameId);
    if (!game) return;
    if (this.bridge.currentFen() !== follow.lastFen) {
      this.pauseFollow('Live follow paused — your analysis board diverged.');
      return;
    }
    const moveKey = game.lastMove?.join('') ?? null;
    if (game.fen !== follow.lastFen || moveKey !== follow.lastMove) {
      const loaded = await this.loadGameToBoard(game.id, { follow: !game.finished, silent: true });
      if (loaded) {
        this.follow = { ...follow, lastFen: game.fen, lastMove: moveKey, active: !game.finished };
        if (!game.finished) this.showFollowBar(follow.label);
        else this.stopFollow(false);
      }
    }
  }

  private showFollowBar(label: string): void {
    const bar = $('#round-follow');
    bar.hidden = false;
    $('#round-follow-text').textContent = `Following ${label} on the analysis board.`;
  }

  private pauseFollow(message: string): void {
    if (this.follow) this.follow = { ...this.follow, active: false };
    $('#round-follow').hidden = true;
    const now = Date.now();
    if (now - this.lastFollowNoticeAt > 1500) {
      this.bridge.notify(message);
      this.lastFollowNoticeAt = now;
    }
    this.updatePolling();
  }

  private stopFollow(notify: boolean): void {
    this.follow = null;
    $('#round-follow').hidden = true;
    if (notify) this.bridge.notify('Stopped following the live game.');
    this.updatePolling();
  }

  private updatePolling(): void {
    const roundViewOpen = !$('#broadcasts-screen').hidden && !$('#broadcasts-round-view').hidden;
    const wantRoundPoll = roundViewOpen || this.follow?.active;
    if (wantRoundPoll) {
      if (this.roundTimer === null) {
        this.roundTimer = window.setInterval(() => void this.refreshRound(false), 8000);
      }
    } else if (this.roundTimer !== null) {
      window.clearInterval(this.roundTimer);
      this.roundTimer = null;
    }
    const listViewOpen = !$('#broadcasts-screen').hidden && !$('#broadcasts-list-view').hidden;
    if (listViewOpen) {
      if (this.listTimer === null) this.listTimer = window.setInterval(() => void this.refreshList(false), 60_000);
    } else if (this.listTimer !== null) {
      window.clearInterval(this.listTimer);
      this.listTimer = null;
    }
  }
}

export function initBroadcasts(bridge: BroadcastBridge): void {
  new BroadcastsArena(bridge);
}
