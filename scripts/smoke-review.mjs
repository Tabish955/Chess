/* One-off: load a game with an obvious blunder and confirm the review pass
 * attaches a blunder badge to the offending move. */
import chromium from '@sparticuz/chromium';
import puppeteer from 'puppeteer-core';
import { inflate } from '../node_modules/@sparticuz/chromium/build/lambdafs.js';
import { join } from 'node:path';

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
await page.goto('http://127.0.0.1:5173', { waitUntil: 'networkidle2', timeout: 60000 });

await page.click('#import-pgn');
await page.waitForSelector('#pgn-input', { timeout: 3000 });
await page.type('#pgn-input', '1. e4 e5 2. Ke2 Nf6 3. d3 *');
await page.click('#pgn-load');
await new Promise(r => setTimeout(r, 500));

await page.click('#review-game');
const done = await page.waitForFunction(() => {
  const el = document.querySelector('#review-summary');
  return el && !el.hasAttribute('hidden') && (el.textContent ?? '').length > 5;
}, { timeout: 150000, polling: 500 }).then(() => true).catch(() => false);

const summary = await page.$eval('#review-summary', el => el.textContent ?? '').catch(() => '');
console.log('review done:', done);
console.log('summary:', summary);
const badges = await page.$$eval('#movelist .review-badge', els => els.map(el => `${el.textContent} (${el.title})`));
console.log('badges:', JSON.stringify(badges, null, 2));
await browser.close();
process.exit(done && badges.length > 0 ? 0 : 1);
