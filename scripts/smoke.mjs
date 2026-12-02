/* Headless smoke test for the built Fianchetto app.
 * Boots the preview build in real Chromium (via @sparticuz/chromium) and
 * exercises the analysis page: engine lines, move list, PGN import/export,
 * board editing, keyboard nav. Saves screenshots to scripts/shots/.
 */
import chromium from '@sparticuz/chromium';
import puppeteer from 'puppeteer-core';
import { inflate } from '../node_modules/@sparticuz/chromium/build/lambdafs.js';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';

// The al2023 shared libraries are normally only extracted on Amazon Linux 2023.
// Inflate them manually so the bundled Chromium finds libnspr4 & friends.
await inflate(join(new URL('../node_modules/@sparticuz/chromium/bin', import.meta.url).pathname, 'al2023.tar.br'));

const BASE = process.env.BASE_URL ?? 'http://127.0.0.1:5173';
const SHOT_DIR = new URL('./shots/', import.meta.url).pathname;
mkdirSync(SHOT_DIR, { recursive: true });

const results = [];
const ok = (name, cond, detail = '') => {
  results.push({ name, ok: !!cond, detail });
  console.log(`${cond ? 'PASS' : 'FAIL'} ${name}${cond ? '' : ` - ${detail}`}`);
};

chromium.setGraphicsMode = true;
const executablePath = await chromium.executablePath();
console.log('chromium at', executablePath);

console.log('LD_LIBRARY_PATH at launch:', process.env.LD_LIBRARY_PATH);
const browser = await puppeteer.launch({
  executablePath,
  args: ['--no-sandbox', '--no-zygote', '--single-process', '--disable-dev-shm-usage', '--disable-gpu', '--headless=new', '--disable-background-networking', '--mute-audio'],
  headless: true,
  defaultViewport: { width: 1600, height: 1000, deviceScaleFactor: 1 },
  env: { ...process.env, LD_LIBRARY_PATH: `/tmp/al2023/lib:${process.env.LD_LIBRARY_PATH ?? ''}` },
});

try {
  const page = await browser.newPage();
  const consoleErrors = [];
  page.on('console', msg => {
    if (msg.type() === 'error') consoleErrors.push(msg.text());
  });
  page.on('pageerror', err => consoleErrors.push(String(err)));

  await page.goto(BASE, { waitUntil: 'networkidle2', timeout: 60000 });
  await page.screenshot({ path: SHOT_DIR + '01-initial.png' });

  // Board renders (chessground: cg-board with 32 pieces at start)
  const pieces = await page.$$eval('#board cg-board piece', els => els.length).catch(() => -1);
  ok('board rendered with pieces', pieces === 32, `pieces found: ${pieces}`);

  // Title / wordmark
  const title = await page.title();
  ok('title mentions Fianchetto', /fianchetto/i.test(title), title);

  // Engine produces lines within ~20s (WASM stockfish)
  await page.waitForFunction(() => document.querySelectorAll('#engine-lines .pv-line').length > 0, { timeout: 45000 }).catch(() => {});
  const lineCount = await page.$$eval('#engine-lines .pv-line', els => els.length).catch(() => 0);
  const depthText = await page.$eval('#engine-depth', el => el.textContent ?? '').catch(() => '');
  ok('engine produced lines', lineCount > 0, `lines=${lineCount}, depth=${depthText}`);
  console.log('depth readout:', depthText);
  await page.screenshot({ path: SHOT_DIR + '02-engine-lines.png' });

  // Eval bar reflects score once lines arrive
  await new Promise(r => setTimeout(r, 500));
  const evalFill = await page.$eval('#evalbar-fill', el => el.style.height).catch(() => '');
  const evalScore = await page.$eval('#evalbar-score', el => el.textContent ?? '').catch(() => '');
  ok('eval bar reflects score', /%$/.test(evalFill) && evalFill !== '50%', `fill=${evalFill} score=${evalScore}`);

  // Best-move chip and arrow point at the engine's top choice
  const chipInfo = await page.evaluate(() => ({
    hidden: document.querySelector('#best-move')?.hidden,
    san: document.querySelector('#best-move-san')?.textContent ?? '',
    arrows: document.querySelectorAll('#board svg.cg-shapes line').length,
  })).catch(() => ({ hidden: true, san: '', arrows: 0 }));
  ok('best move chip shows the engine move', chipInfo.hidden === false && chipInfo.san.trim().length > 0, JSON.stringify(chipInfo));
  ok('best-move arrow is drawn', chipInfo.arrows > 0, `arrows=${chipInfo.arrows}`);

  // Click the first New Game / move a pawn via clicking squares? Use PGN import flow instead:
  // open import modal, paste a PGN, confirm
  const pgn = '1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 *';
  // Find the import button by text
  await page.click('#import-pgn');
  await page.waitForSelector('#pgn-input', { timeout: 3000 });
  await page.type('#pgn-input', pgn);
  await page.click('#pgn-load');
  await new Promise(r => setTimeout(r, 800));
  const movesText = await page.$eval('#movelist', el => el.textContent ?? '').catch(() => '');
  ok('movelist shows imported game', /Bb5/.test(movesText), movesText.slice(0, 200));
  await page.screenshot({ path: SHOT_DIR + '03-imported-game.png' });

  // Move list renders the game
  const movesAll = await page.$eval('#movelist', el => el.textContent ?? '').catch(() => '');
  ok('movelist renders full game', /Bb5/.test(movesAll) && /Nf3/.test(movesAll), movesAll.slice(0, 200));

  // The opening book names the line of the current position
  await page.keyboard.press('End');
  await new Promise(r => setTimeout(r, 300));
  const ruyOpening = await page.$eval('#game-opening-name', el => el.textContent ?? '').catch(() => '');
  const ruyEco = await page.$eval('#game-opening-eco', el => el.textContent ?? '').catch(() => '');
  ok('opening names the imported Ruy Lopez', /Ruy Lopez/i.test(ruyOpening), `eco=${ruyEco} name=${ruyOpening}`);
  await page.click('#nav-start');
  await new Promise(r => setTimeout(r, 200));

  // Illegal moves are rejected and never reach the board or the tree
  const boardBox = await page.$eval('#board cg-board', el => {
    const r = el.getBoundingClientRect();
    return { x: r.x, y: r.y, w: r.width, h: r.height };
  });
  const clickSquare = async (name) => {
    const file = name.charCodeAt(0) - 97;
    const rank = Number(name[1]) - 1;
    const s = boardBox.w / 8;
    await page.mouse.click(boardBox.x + (file + 0.5) * s, boardBox.y + (7 - rank + 0.5) * s);
    await new Promise(r => setTimeout(r, 250));
  };
  const moveCount = () => page.$$eval('#movelist .move-btn', els => els.length).catch(() => 0);
  const countBefore = await moveCount();
  await clickSquare('e2');
  await clickSquare('e5'); // pawn cannot move three squares
  const countAfterJump = await moveCount();
  ok('illegal pawn jump is rejected', countAfterJump === countBefore, `before=${countBefore} after=${countAfterJump}`);
  const whitePawnsLeft = await page.$$eval('#board cg-board piece.white.pawn', els => els.length).catch(() => -1);
  ok('illegal move leaves all eight white pawns in place', whitePawnsLeft === 8, `pawns=${whitePawnsLeft}`);
  await clickSquare('e7');
  await clickSquare('e5'); // black to move is not; and it is white to move anyway
  const countAfterBlackTry = await moveCount();
  ok('moving out of turn is rejected', countAfterBlackTry === countBefore, `before=${countBefore} after=${countAfterBlackTry}`);

  // SAN input: jump/play via notation from the root position
  await page.click('#nav-start');
  await page.type('#san-input', 'e4');
  await page.keyboard.press('Enter');
  await new Promise(r => setTimeout(r, 300));
  const currentSan = await page.$eval('#movelist [aria-current="true"]', el => el.textContent ?? '').catch(() => '');
  ok('SAN input plays e4', currentSan === 'e4', `current=${currentSan}`);
  const openingE4 = await page.$eval('#game-opening-name', el => el.textContent ?? '').catch(() => '');
  ok('opening names the King\'s Pawn after e4', /King.s Pawn/i.test(openingE4), openingE4);
  await page.click('#nav-start');
  await page.type('#san-input', 'd4');
  await page.keyboard.press('Enter');
  await new Promise(r => setTimeout(r, 200));
  await page.type('#san-input', 'e5');
  await page.keyboard.press('Enter');
  await new Promise(r => setTimeout(r, 300));
  const englund = await page.$eval('#game-opening-name', el => el.textContent ?? '').catch(() => '');
  const englundEco = await page.$eval('#game-opening-eco', el => el.textContent ?? '').catch(() => '');
  ok('opening detects the Englund Gambit after 1.d4 e5', /Englund/i.test(englund), `eco=${englundEco} name=${englund}`);
  await page.click('#nav-start');
  await page.type('#san-input', 'zz9');
  await page.keyboard.press('Enter');
  await new Promise(r => setTimeout(r, 150));
  const hintVisible = await page.$eval('#san-hint', el => !el.hidden).catch(() => false);
  ok('SAN hint shows on garbage', hintVisible);
  await page.click('#nav-start');

  // Click a move in the list to seek
  await page.keyboard.press('Home');
  await new Promise(r => setTimeout(r, 200));
  await page.keyboard.press('End');
  await new Promise(r => setTimeout(r, 300));

  // Review pass (simplified local accuracy) on the loaded game
  await page.click('#review-game');
  const reviewDone = await page.waitForFunction(() => {
    const el = document.querySelector('#review-summary');
    return el && !el.hasAttribute('hidden') && (el.textContent ?? '').length > 5;
  }, { timeout: 150000, polling: 500 }).then(() => true).catch(() => false);
  const summaryText = await page.$eval('#review-summary', el => el.textContent ?? '').catch(() => '');
  ok('review summary appears', reviewDone && /accuracy/i.test(summaryText), summaryText.slice(0, 200));
  await page.screenshot({ path: SHOT_DIR + '03c-review.png' });
  const badgeCount = await page.$$eval('#movelist .review-badge', els => els.length).catch(() => 0);
  console.log('review badges:', badgeCount);

  // Blindfold hides the pieces
  await page.click('#blindfold');
  await new Promise(r => setTimeout(r, 250));
  const blindfolded = await page.$eval('#board', el => {
    const piece = el.querySelector('cg-board piece');
    return el.classList.contains('blindfold') && piece && getComputedStyle(piece).opacity === '0';
  }).catch(() => false);
  ok('blindfold hides pieces', blindfolded);
  await page.screenshot({ path: SHOT_DIR + '03d-blindfold.png' });
  await page.click('#blindfold');
  await new Promise(r => setTimeout(r, 250));

  // Cloud eval toggle present and on by default (a cloud miss falls back to local Stockfish)
  const cloudOn = await page.$eval('#cloud-eval', el => el.checked).catch(() => false);
  ok('cloud eval toggle present and enabled', cloudOn);

  // Terminal positions stop the engine and report the result
  const matePgn = '1. f3 e5 2. g4 Qh4# 0-1';
  await page.click('#import-pgn');
  await page.waitForSelector('#pgn-input', { timeout: 3000 });
  await page.evaluate(() => { document.querySelector('#pgn-input').value = ''; });
  await page.type('#pgn-input', matePgn);
  await page.click('#pgn-load');
  await new Promise(r => setTimeout(r, 600));
  await page.keyboard.press('End');
  await new Promise(r => setTimeout(r, 800));
  const terminalText = await page.$eval('#engine-idle', el => el.textContent ?? '').catch(() => '');
  const terminalScore = await page.$eval('#evalbar-score', el => el.textContent ?? '').catch(() => '');
  ok('terminal position stops engine with game over message', /checkmate|stalemate|draw/i.test(terminalText), `idle=${terminalText}`);
  console.log('terminal eval bar shows:', terminalScore);
  // Back to the example game for the remaining checks
  await page.click('#nav-start');

  // About modal opens and closes
  await page.click('#about-open');
  await new Promise(r => setTimeout(r, 200));
  const modalVisible = await page.$eval('#modal', el => !el.hasAttribute('hidden')).catch(() => false);
  ok('about modal opens', modalVisible);
  await page.keyboard.press('Escape');
  await new Promise(r => setTimeout(r, 200));

  // Editor tab switches and palette renders
  await page.click('#tab-editor');
  await new Promise(r => setTimeout(r, 300));
  const paletteItems = await page.$$eval('#palette *', els => els.length).catch(() => 0);
  ok('editor palette renders', paletteItems > 0, `palette children: ${paletteItems}`);
  await page.screenshot({ path: SHOT_DIR + '03b-editor.png' });
  await page.click('#tab-engine');
  await new Promise(r => setTimeout(r, 200));

  // No hard console errors (network failures to lichess endpoints are expected offline and logged as warnings, not errors)
  const fatal = consoleErrors.filter(e => !/lichess|explorer|tablebase|cloud-eval|net::|Failed to fetch|fetch/i.test(e));
  ok('no fatal console errors', fatal.length === 0, fatal.join(' | ').slice(0, 400));

  await page.screenshot({ path: SHOT_DIR + '04-final.png' });
} finally {
  await browser.close();
}

const failed = results.filter(r => !r.ok).length;
console.log(failed === 0 ? `\nALL SMOKE TESTS PASS (${results.length})` : `\n${failed}/${results.length} SMOKE FAILURES`);
process.exit(failed === 0 ? 0 : 1);
