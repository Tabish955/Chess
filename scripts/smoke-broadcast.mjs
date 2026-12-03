/* Stub the broadcast feed at the browser boundary and verify the arena:
 * list -> round -> boards/clocks -> one-click analysis load.
 * Network to lichess.org is not reachable from this sandbox, so every API
 * response is mocked; nothing here verifies the live service.
 */
import chromium from '@sparticuz/chromium';
import puppeteer from 'puppeteer-core';
import { inflate } from '../node_modules/@sparticuz/chromium/build/lambdafs.js';
import { join } from 'node:path';

await inflate(join(new URL('../node_modules/@sparticuz/chromium/bin', import.meta.url).pathname, 'al2023.tar.br'));
chromium.setGraphicsMode = true;
const executablePath = await chromium.executablePath();

const BASE = process.env.BASE_URL ?? 'http://127.0.0.1:5173';
const now = Date.now();
const liveRoundId = 'roundLive1';
const liveGameId = 'game0001';
const finishedGameId = 'game0002';

const ndjson = [
  {
    tour: {
      id: 'tourLive1',
      name: 'Example Invitational 2026',
      slug: 'example-invitational-2026',
      createdAt: now - 86400000,
      url: 'https://lichess.org/broadcast/example-invitational-2026/tourLive1',
      tier: 5,
      group: 'Example Invitational',
      info: { location: 'Karachi', players: 'Alpha, Beta, Gamma, Delta', tc: '90+30', format: 'Classical round-robin' },
      description: 'A test broadcast with live boards.',
    },
    rounds: [
      { id: liveRoundId, name: 'Round 3', slug: 'round-3', startsAt: now - 3600000, url: `https://lichess.org/broadcast/example-invitational-2026/round-3/${liveRoundId}` },
    ],
    defaultRoundId: liveRoundId,
    group: 'Example Invitational',
  },
  {
    tour: {
      id: 'tourNext1',
      name: 'Harbour Open 2027',
      slug: 'harbour-open-2027',
      createdAt: now - 4000000,
      url: 'https://lichess.org/broadcast/harbour-open-2027/tourNext1',
      tier: 3,
      info: { location: 'Lahore', players: 'Test players', tc: '60+30', format: 'Open Swiss' },
    },
    rounds: [{ id: 'roundNext1', name: 'Round 1', slug: 'round-1', startsAt: now + 7200000, url: 'https://lichess.org/broadcast/harbour-open-2027/round-1/roundNext1' }],
    defaultRoundId: 'roundNext1',
  },
  {
    tour: {
      id: 'tourDone1',
      name: 'Ridge Rapid 2026',
      slug: 'ridge-rapid-2026',
      createdAt: now - 604800000,
      url: 'https://lichess.org/broadcast/ridge-rapid-2026/tourDone1',
      tier: 2,
      info: { location: 'Islamabad', players: 'Finalists', tc: '15+10', format: 'Rapid final' },
    },
    rounds: [{ id: 'roundDone1', name: 'Final', slug: 'final', startsAt: now - 172800000, finishedAt: now - 172000000, finished: true, url: 'https://lichess.org/broadcast/ridge-rapid-2026/final/roundDone1' }],
    defaultRoundId: 'roundDone1',
  },
].map(line => JSON.stringify(line)).join('\n') + '\n';

const liveFen = 'r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3';
const finishedFen = 'r1bqk2r/pppp1ppp/2n2n2/2b1p3/2B1P3/5N2/PPPP1PPP/RNBQ1RK1 b kq - 5 4';
const roundJson = {
  round: { id: liveRoundId, name: 'Round 3', slug: 'round-3', startsAt: now - 3600000, url: `https://lichess.org/broadcast/example-invitational-2026/round-3/${liveRoundId}` },
  tour: {
    id: 'tourLive1',
    name: 'Example Invitational 2026',
    slug: 'example-invitational-2026',
    url: 'https://lichess.org/broadcast/example-invitational-2026/tourLive1',
    tier: 5,
    info: { location: 'Karachi', players: 'Alpha, Beta, Gamma, Delta', tc: '90+30', format: 'Classical round-robin' },
  },
  study: { writeable: false, features: { chat: true, computer: true, explorer: true } },
  games: [
    {
      id: liveGameId,
      name: 'Alpha - Beta',
      fen: liveFen,
      players: [
        { name: 'Alpha', title: 'GM', rating: 2700, fed: 'IND', clock: 354900 },
        { name: 'Beta', title: 'IM', rating: 2450, fed: 'PAK', clock: 300000 },
      ],
      lastMove: 'e7e5',
      status: '*',
      thinkTime: 42,
    },
    {
      id: finishedGameId,
      name: 'Gamma - Delta',
      fen: finishedFen,
      players: [
        { name: 'Gamma', title: 'GM', rating: 2680, fed: 'FRA', clock: 120000 },
        { name: 'Delta', rating: 2380, fed: 'USA', clock: 95000 },
      ],
      lastMove: 'g1f3',
      status: '1-0',
    },
  ],
};

const pgn = `[Event "Example Invitational 2026"]
[Site "https://lichess.org/broadcast/example-invitational-2026/round-3/${liveRoundId}/${liveGameId}"]
[Date "2026.12.02"]
[Round "3.1"]
[White "Alpha"]
[Black "Beta"]
[Result "*"]
[ECO "B00"]
[Opening "King's Pawn Opening"]

1. e4 { [%eval 0.3] [%clk 1:30:00] } 1... e5 { [%eval 0.18] [%clk 1:29:40] } 2. Nf3 { [%eval 0.9] [%clk 1:29:30] } { Mistake. Bb5 was best. } 2... Nc6 { [%eval 0.35] [%clk 1:29:00] } *

[Event "Example Invitational 2026"]
[Site "https://lichess.org/broadcast/example-invitational-2026/round-3/${liveRoundId}/${finishedGameId}"]
[Date "2026.12.02"]
[Round "3.2"]
[White "Gamma"]
[Black "Delta"]
[Result "1-0"]
[ECO "C50"]
[Opening "Italian Game"]

1. e4 { [%eval 0.25] [%clk 2:00:00] } 1... e5 { [%eval 0.25] [%clk 2:00:00] } 2. Nf3 { [%eval 0.3] [%clk 1:59:00] } 2... Nc6 { [%eval 0.28] [%clk 1:59:00] } 3. Bb5 { [%eval 0.4] [%clk 1:58:00] } 3... Bc5 { [%eval 0.3] [%clk 1:58:00] } 4. O-O { [%eval 0.45] [%clk 1:57:00] } 1-0
`;

const browser = await puppeteer.launch({
  executablePath,
  args: ['--no-sandbox', '--no-zygote', '--single-process', '--disable-dev-shm-usage', '--disable-gpu', '--headless=new', '--mute-audio'],
  headless: true,
  defaultViewport: { width: 1500, height: 980 },
  env: { ...process.env, LD_LIBRARY_PATH: `/tmp/al2023/lib:${process.env.LD_LIBRARY_PATH ?? ''}` },
});

const page = await browser.newPage();
page.on('pageerror', err => console.log('pageerror:', String(err)));

await page.setRequestInterception(true);
page.on('request', request => {
  const url = request.url();
  if (url === 'https://lichess.org/api/broadcast?nb=50') {
    request.respond({ status: 200, contentType: 'application/x-ndjson', headers: { 'Access-Control-Allow-Origin': '*' }, body: ndjson });
    return;
  }
  if (url === `https://lichess.org/api/broadcast/-/-/${liveRoundId}`) {
    request.respond({ status: 200, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' }, body: JSON.stringify(roundJson) });
    return;
  }
  if (url === `https://lichess.org/api/broadcast/round/${liveRoundId}.pgn`) {
    request.respond({ status: 200, contentType: 'application/x-chess-pgn', headers: { 'Access-Control-Allow-Origin': '*' }, body: pgn });
    return;
  }
  if (/^https:\/\/explorer\.lichess\.ovh\/lichess\?/.test(url)) {
    const lichessDb = {
      opening: { eco: 'C20', name: 'Open Game' },
      white: 8000, draws: 3000, black: 6500,
      moves: [
        { uci: 'g1f3', san: 'Nf3', white: 2900, draws: 1100, black: 2400, games: 6400 },
        { uci: 'e2e4', san: 'e4', white: 2500, draws: 900, black: 2100, games: 5500 },
      ],
      topGames: [],
    };
    request.respond({ status: 200, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' }, body: JSON.stringify(lichessDb) });
    return;
  }
  if (/^https:\/\/explorer\.lichess\.ovh\/masters\?/.test(url)) {
    const masters = {
      opening: { eco: 'B00', name: "King's Pawn Opening" },
      white: 1200, draws: 400, black: 900,
      moves: [
        { uci: 'e2e4', san: 'e4', white: 620, draws: 210, black: 480, games: 1310 },
        { uci: 'd2d4', san: 'd4', white: 540, draws: 170, black: 390, games: 1100 },
        { uci: 'g1f3', san: 'Nf3', white: 310, draws: 96, black: 210, games: 616 },
      ],
      topGames: [
        { uci: 'e2e4', id: 'topgame1a', winner: 'white', year: 2024, white: { name: 'Nepomniachtchi, Ian', rating: 2758 }, black: { name: 'Praggnanandhaa, R', rating: 2747 } },
        { uci: 'e2e4', id: 'topgame2b', winner: 'draw', year: 2023, white: { name: 'Sindarov, Javokhir', rating: 2782 }, black: { name: 'Gukesh, D', rating: 2710 } },
      ],
    };
    request.respond({ status: 200, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' }, body: JSON.stringify(masters) });
    return;
  }
  if (/lichess\.(org|ovh)/.test(url)) {
    request.respond({ status: 404, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' }, body: '{}' });
    return;
  }
  request.continue();
});

const results = [];
const check = (name, ok, detail = '') => {
  results.push({ name, ok: !!ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${ok ? '' : ` - ${detail}`}`);
};

await page.goto(BASE, { waitUntil: 'networkidle2', timeout: 60000 });
await page.click('#broadcasts-open');
await page.waitForSelector('.broadcast-card', { timeout: 5000 });
const cardCount = await page.$$eval('.broadcast-card', cards => cards.length);
check('broadcast list renders events', cardCount === 3, `cards=${cardCount}`);
const liveChip = await page.$eval('.broadcast-card.phase-live .status-chip', el => el.textContent ?? '');
check('live event is marked live', /live/i.test(liveChip), liveChip);

// Search narrows the local list
await page.type('#broadcasts-search', 'Karachi');
await new Promise(resolve => setTimeout(resolve, 150));
const filtered = await page.$$eval('.broadcast-card', cards => cards.length);
check('broadcast search filters cards', filtered === 1, `cards=${filtered}`);
await page.$eval('#broadcasts-search', el => { el.value = ''; el.dispatchEvent(new Event('input', { bubbles: true })); });

// Open the live round and inspect the boards
await page.click('.broadcast-card.phase-live');
await page.waitForSelector('.game-card', { timeout: 5000 });
const gameCount = await page.$$eval('#games-grid .game-card', cards => cards.length);
check('round renders all boards', gameCount === 2, `games=${gameCount}`);
const clock = await page.$eval('.player-clock[data-color="w"]', el => el.textContent ?? '');
check('clocks render from metadata', /^\d{2}:\d{2}:\d{2}$/.test(clock) && clock !== '--:--:--', clock);
const miniPieces = await page.$$eval('.mini-board .sprite', els => els.length);
check('mini boards render pieces', miniPieces >= 60, `sprite count=${miniPieces}`);
const title = await page.$eval('#round-title', el => el.textContent ?? '');
check('round header shows tournament and round', /Example Invitational/.test(title) && /Round 3/.test(title), title);
await page.waitForFunction(() => document.querySelectorAll('.eco-chip').length >= 1, { timeout: 5000 }).catch(() => {});
const ecoChip = await page.$eval('.eco-chip', el => el.textContent ?? '').catch(() => '');
check('pgn feed populates ECO chip', /B00|C50/.test(ecoChip), ecoChip);
const evalGauge = await page.$eval('.mini-eval[role="meter"]', el => el.getAttribute('aria-valuenow') ?? '').catch(() => '');
check('mini eval gauge renders a percentage', /^\d{1,3}$/.test(evalGauge) && Number(evalGauge) > 0 && Number(evalGauge) < 100, String(evalGauge));
const thinkShown = await page.$$eval('.mini-think', els => els.length);
check('think time renders on the live board', thinkShown >= 1, `think chips=${thinkShown}`);

// Filter to live boards only, then back to all
await page.click('[data-round-filter="live"]');
const liveOnly = await page.$$eval('#games-grid .game-card', cards => cards.length);
check('live filter shows only ongoing boards', liveOnly === 1, `games=${liveOnly}`);
const filterPressed = await page.$eval('[data-round-filter="live"]', el => el.getAttribute('aria-pressed'));
check('live filter button is pressed', filterPressed === 'true', String(filterPressed));
await page.click('[data-round-filter="finished"]');
const finishedOnly = await page.$$eval('#games-grid .game-card', cards => cards.length);
check('finished filter shows only completed boards', finishedOnly === 1, `games=${finishedOnly}`);
await page.click('[data-round-filter="all"]');
const allCards = await page.$$eval('#games-grid .game-card', cards => cards.length);
check('all filter restores every board', allCards === 2, `games=${allCards}`);

// Clicking the card opens the in-arena spectate view
await page.click(`[data-game-id="${liveGameId}"]`);
await page.waitForSelector('#broadcasts-game-view:not([hidden])', { timeout: 5000 });
const squareCount = await page.$$eval('#game-board .game-square', els => els.length);
check('game view renders the board', squareCount === 64, `squares=${squareCount}`);
const barNames = await page.$$eval('.game-player-bar', els => els.map(el => el.textContent ?? '').join('|'));
check('game view renders both player bars', /Alpha/.test(barNames) && /Beta/.test(barNames), barNames);
const bigClock = await page.$eval('.player-clock-big[data-color="w"]', el => el.textContent ?? '');
check('game view clock is populated', /^\d{2}:\d{2}:\d{2}$/.test(bigClock) && bigClock !== '--:--:--', bigClock);
const avatarCount = await page.$$eval('.player-avatar', els => els.length);
check('game view renders player avatars', avatarCount === 2, `avatars=${avatarCount}`);
const openingEco = await page.$eval('#game-view-opening-eco', el => el.textContent ?? '').catch(() => '');
check('game view shows the opening ECO', /^(B00|A|B|C|D|E)\d{2}$/.test(openingEco), openingEco);
await page.waitForFunction(() => document.querySelectorAll('.explorer-move-row').length >= 3, { timeout: 6000 }).catch(() => {});
const moveRows = await page.$$eval('.explorer-move-row', els => els.length);
check('masters moves render for the position', moveRows >= 3, `rows=${moveRows}`);
const explorerGames = await page.$eval('#game-explorer-games', el => el.textContent ?? '').catch(() => '');
check('masters game count renders', /masters games/.test(explorerGames), explorerGames);
await page.click('[data-explorer-tab="lichess"]');
await page.waitForFunction(() => /lichess games/.test(document.getElementById('game-explorer-games')?.textContent ?? ''), { timeout: 6000 }).catch(() => {});
const lichessGames = await page.$eval('#game-explorer-games', el => el.textContent ?? '').catch(() => '');
check('lichess tab shows lichess database totals', /lichess games/.test(lichessGames), lichessGames);
const lichessRows = await page.$$eval('.explorer-move-row', els => els.length);
check('lichess tab renders its own moves', lichessRows >= 2, `rows=${lichessRows}`);
await page.click('[data-explorer-tab="masters"]');
await page.waitForFunction(() => /masters games/.test(document.getElementById('game-explorer-games')?.textContent ?? ''), { timeout: 6000 }).catch(() => {});
const mastersGamesAgain = await page.$eval('#game-explorer-games', el => el.textContent ?? '').catch(() => '');
check('switching back to masters restores masters totals', /masters games/.test(mastersGamesAgain), mastersGamesAgain);
await page.waitForFunction(() => document.querySelectorAll('.top-game-row').length >= 2, { timeout: 6000 }).catch(() => {});
const topGames = await page.$eval('#game-top-games', el => el.textContent ?? '').catch(() => '');
check('top games render from the masters feed', /Nepomniachtchi/.test(topGames), topGames.slice(0, 120));
const momentText = await page.$eval('#game-moments', el => el.textContent ?? '').catch(() => '');
check('key moments surface feed annotations', /mistake/i.test(momentText), momentText.slice(0, 120));
const evalChips = await page.$$eval('#game-moves .move-eval', els => els.length);
check('move list shows per-move eval chips', evalChips >= 1, `chips=${evalChips}`);
await page.waitForFunction(() => document.querySelectorAll('#game-engine-lines .engine-line-row').length >= 1, { timeout: 25000 }).catch(() => {});
const engineLines = await page.$$eval('#game-engine-lines .engine-line-row', els => els.length);
check('local engine produces lines in the game view', engineLines >= 1, `lines=${engineLines}`);
const evalBig = await page.$eval('#game-eval-big', el => el.textContent ?? '').catch(() => '');
check('big evaluation is populated', /^[+–-]?(M|\d)/.test(evalBig), evalBig);
await page.click('#game-engine-toggle');
const engineOffText = await page.$eval('#game-engine-lines', el => el.textContent ?? '');
check('engine toggle switches the engine off', /off/i.test(engineOffText), engineOffText.slice(0, 80));
await page.waitForFunction(() => true, { timeout: 100 });
await page.click('#game-engine-toggle');
const moveCells = await page.$$eval('#game-moves .move-cell', els => els.map(el => el.textContent ?? '').join('|'));
check('move list contains the played moves', /e4/.test(moveCells) && /Nc6/.test(moveCells), moveCells.slice(0, 120));
await page.click('#game-moves .move-cell[data-idx="0"]');
const backToLiveVisible = await page.$eval('#game-back-to-live', el => !(el instanceof HTMLElement && el.hidden));
check('seeking earlier reveals the back-to-live control', backToLiveVisible, 'hidden');
await page.click('#game-back-to-live');
const backToLiveHidden = await page.$eval('#game-back-to-live', el => el instanceof HTMLElement && el.hidden);
check('back to live returns to the latest position', backToLiveHidden, 'visible');
await page.click('#game-back-to-round');
await page.waitForSelector('#games-grid .game-card:not(.skeleton) [data-action="analyse"]', { timeout: 5000 });
await new Promise(r => setTimeout(r, 400));
const roundCardsAgain = await page.$$eval('#games-grid .game-card', cards => cards.length);
check('back to round restores the board grid', roundCardsAgain === 2, `games=${roundCardsAgain}`);

// One click loads the game into the analysis board and leaves the arena
await page.click(`[data-game-id="${liveGameId}"] [data-action="analyse"]`);
await page.waitForFunction(() => !document.body.classList.contains('broadcasts-open'), { timeout: 5000 });
await page.waitForFunction(() => /Nf3/.test(document.querySelector('#movelist')?.textContent ?? ''), { timeout: 8000 });
const moves = await page.$eval('#movelist', el => el.textContent ?? '');
check('watch live loads PGN into analysis', /Nf3/.test(moves) && /Nc6/.test(moves), moves.slice(0, 200));
const resultBadge = await page.$eval('#result-badge', el => el.textContent ?? '').catch(() => '');
check('ongoing game has no result badge', resultBadge === '' || resultBadge === '*', resultBadge);

// Deep-linking to a round should reopen the arena on that round
await page.goto(`${BASE}#broadcasts/round/${liveRoundId}`, { waitUntil: 'networkidle2', timeout: 60000 });
await page.waitForSelector('.game-card', { timeout: 5000 });
const deepTitle = await page.$eval('#round-title', el => el.textContent ?? '');
check('deep link opens the round directly', /Round 3/.test(deepTitle), deepTitle);

await browser.close();
const failed = results.filter(r => !r.ok).length;
console.log(failed === 0 ? `ALL BROADCAST TESTS PASS (${results.length})` : `${failed} BROADCAST TEST(S) FAILED`);
process.exit(failed === 0 ? 0 : 1);
