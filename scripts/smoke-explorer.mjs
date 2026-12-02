/* One-off: stub the lichess explorer + tablebase endpoints and verify the
 * explorer table and opening name render correctly (network to lichess.ovh is
 * not reachable from this sandbox, so we mock at the browser level). */
import chromium from '@sparticuz/chromium';
import puppeteer from 'puppeteer-core';
import { inflate } from '../node_modules/@sparticuz/chromium/build/lambdafs.js';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';

const SHOT_DIR = new URL('./shots/', import.meta.url).pathname;
mkdirSync(SHOT_DIR, { recursive: true });

await inflate(join(new URL('../node_modules/@sparticuz/chromium/bin', import.meta.url).pathname, 'al2023.tar.br'));
chromium.setGraphicsMode = true;
const executablePath = await chromium.executablePath();

const browser = await puppeteer.launch({
  executablePath,
  args: ['--no-sandbox', '--no-zygote', '--single-process', '--disable-dev-shm-usage', '--disable-gpu', '--headless=new', '--mute-audio'],
  headless: true,
  defaultViewport: { width: 1600, height: 1000 },
  env: { ...process.env, LD_LIBRARY_PATH: `/tmp/al2023/lib:${process.env.LD_LIBRARY_PATH ?? ''}` },
});

const page = await browser.newPage();
page.on('pageerror', err => console.log('pageerror:', String(err)));

await page.setRequestInterception(true);
page.on('request', req => { if (!req.url().startsWith('data:')) console.log('REQ', req.method(), req.url().slice(0, 140)); });
page.on('requestfailed', req => console.log('REQ-FAILED', req.url().slice(0, 140), req.failure()?.errorText));
page.on('request', request => {
  const url = request.url();
  if (url.startsWith('https://explorer.lichess.ovh/masters')) {
    request.respond({
      status: 200,
      contentType: 'application/json',
      headers: { 'Access-Control-Allow-Origin': '*' },
      body: JSON.stringify({
        opening: { eco: 'C60', name: 'Ruy Lopez' },
        moves: [
          { uci: 'g1f3', san: 'Nf3', white: 900, draws: 500, black: 300, games: 1700 },
          { uci: 'b1c3', san: 'Nc3', white: 400, draws: 220, black: 180, games: 800 },
          { uci: 'c2c3', san: 'c3', white: 150, draws: 90, black: 110, games: 350 },
        ],
      }),
    });
    return;
  }
  if (url.startsWith('https://tablebase.lichess.ovh/')) {
    request.respond({
      status: 200,
      contentType: 'application/json',
      headers: { 'Access-Control-Allow-Origin': '*' },
      body: JSON.stringify({
        category: 'win',
        dtz: 12,
        moves: [
          { uci: 'e2e4', san: 'e4', category: 'win', dtz: 10, dtm: 42, zeroing: false, checkmate: false, stalemate: false },
        ],
      }),
    });
    return;
  }
  request.continue();
});

await page.goto('http://127.0.0.1:5173', { waitUntil: 'networkidle2', timeout: 60000 });
page.on('console', msg => {
  if (msg.type() === 'error' || msg.type() === 'warning') console.log('console', msg.type(), ':', msg.text());
});
await page.click('#tab-explorer');
await new Promise(r => setTimeout(r, 2500));
console.log('status after wait:', await page.$eval('#explorer-status', el => el.textContent ?? '(empty)').catch(() => '(missing)'));

await page.waitForFunction(() => {
  const rows = document.querySelectorAll('#explorer-table tbody tr');
  return rows.length > 0;
}, { timeout: 8000, polling: 200 }).catch(() => {});
await new Promise(r => setTimeout(r, 400));

const rowCount = await page.$$eval('#explorer-table tbody tr', rows => rows.length).catch(() => 0);
const openingText = await page.$eval('#opening-name', el => el.textContent ?? '').catch(() => '');
const firstRow = await page.$eval('#explorer-table tbody tr', el => el.textContent ?? '').catch(() => '');
console.log('explorer rows:', rowCount);
console.log('opening:', openingText);
console.log('first row:', firstRow.slice(0, 120));
okLike: {
  var ok = rowCount === 3 && /C60/.test(openingText) && /Nf3/.test(firstRow);
  console.log('EXPLORER STUB TEST', ok ? 'PASS' : 'FAIL');
}
await page.screenshot({ path: SHOT_DIR + '05-explorer.png' });

// Tablebase endgame: load a 3-piece FEN, verdict should come from the stubbed Syzygy endpoint
await page.click('#load-fen');
await page.waitForSelector('#fen-input', { timeout: 3000 });
await page.type('#fen-input', '8/8/8/8/8/8/6k1/4K2q w - - 0 1');
await page.click('#fen-load');
await new Promise(r => setTimeout(r, 2500));
const tbVerdict = await page.$eval('#tb-verdict', el => el.textContent ?? '').catch(() => '');
const tbMoves = await page.$eval('#tb-moves', el => el.textContent ?? '').catch(() => '');
console.log('tablebase verdict:', JSON.stringify(tbVerdict));
console.log('tablebase moves:', JSON.stringify(tbMoves.slice(0, 120)));
const tbShown = await page.$eval('#tablebase', el => el.hidden !== true).catch(() => false);
console.log('tablebase panel visible:', tbShown);
await page.screenshot({ path: SHOT_DIR + '06-tablebase.png', fullPage: false });
const tbPass = /win|loss|draw|cursed|blessed/i.test(tbVerdict);
console.log('TABLEBASE STUB TEST', tbPass ? 'PASS' : 'FAIL');
await browser.close();
process.exit(0);
