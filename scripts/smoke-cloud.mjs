/* Stub the Lichess cloud-eval endpoint at the browser boundary and verify the
 * hybrid path:
 *   1) cloud 404 everywhere  -> local Stockfish keeps evaluating (no stall)
 *   2) cloud hit for startpos -> cloud lines shown (depth readout mentions cloud)
 *   3) cloud toggle off       -> falls back to local Stockfish
 * Network to lichess.org is not reachable from this sandbox, so the endpoint
 * is mocked; nothing here verifies the live API.
 */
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

const state = { mode: 'miss' }; // 'miss' | 'hit'

await page.setRequestInterception(true);
page.on('request', request => {
  const url = request.url();
  if (url.startsWith('https://lichess.org/api/cloud-eval')) {
    const isStartpos = /rnbqkbnr/i.test(url) && /KQkq/i.test(url);
    if (state.mode === 'hit' && isStartpos) {
      request.respond({
        status: 200,
        contentType: 'application/json',
        headers: { 'Access-Control-Allow-Origin': '*' },
        body: JSON.stringify({
          fen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
          knodes: 99999,
          depth: 40,
          pvs: [
            { moves: 'e2e4 e7e5 g1f3 b8c6', cp: 30 },
            { moves: 'd2d4 d7d5 c2c4', cp: 22 },
            { moves: 'c2c4 e7e5', cp: 18 },
          ],
        }),
      });
    } else {
      request.respond({
        status: 404,
        contentType: 'application/json',
        headers: { 'Access-Control-Allow-Origin': '*' },
        body: '{}',
      });
    }
    return;
  }
  // Keep the sandbox honest: no accidental live calls.
  if (/lichess\.(org|ovh)/.test(url)) {
    request.respond({ status: 404, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' }, body: '{}' });
    return;
  }
  request.continue();
});

const sleep = ms => new Promise(r => setTimeout(r, ms));
const results = [];
const check = (name, ok, detail = '') => {
  results.push({ name, ok: !!ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${ok ? '' : ` - ${detail}`}`);
};

// ---------- Phase 1: cloud misses everywhere; local Stockfish must carry the evaluation
state.mode = 'miss';
await page.goto('http://127.0.0.1:5173', { waitUntil: 'networkidle2', timeout: 60000 });
await page.waitForFunction(() => document.querySelectorAll('#engine-lines .pv-line').length > 0, { timeout: 60000, polling: 500 }).catch(() => {});
const localDepth = await page.$eval('#engine-depth', el => el.textContent ?? '').catch(() => '');
const localLines = await page.$$eval('#engine-lines .pv-line', els => els.length).catch(() => 0);
check('local engine evaluates despite cloud 404', localLines > 0, `lines=${localLines}`);
check('depth readout is local, not cloud', !/cloud/i.test(localDepth), localDepth);

// ---------- Phase 2: cloud hit for the start position; panel should show the cloud eval
state.mode = 'hit';
await page.reload({ waitUntil: 'networkidle2', timeout: 60000 });
const cloudShown = await page.waitForFunction(
  () => /cloud/i.test(document.querySelector('#engine-depth')?.textContent ?? ''),
  { timeout: 15000, polling: 250 },
).then(() => true).catch(() => false);
const cloudDepth = await page.$eval('#engine-depth', el => el.textContent ?? '').catch(() => '');
check('cloud eval shown when available', cloudShown, cloudDepth);
const cloudPvText = await page.$eval('#engine-lines', el => el.textContent ?? '').catch(() => '');
check('cloud PV rendered', /e4/.test(cloudPvText), cloudPvText.slice(0, 120));

// ---------- Phase 3: toggling cloud eval off falls back to local Stockfish
await page.click('#cloud-eval');
await sleep(4000);
const afterToggle = await page.$eval('#engine-depth', el => el.textContent ?? '').catch(() => '');
const toggledLines = await page.$$eval('#engine-lines .pv-line', els => els.length).catch(() => 0);
check('disabling cloud eval falls back to local engine lines', toggledLines > 0 && !/cloud/i.test(afterToggle), `depth=${afterToggle} lines=${toggledLines}`);
// restore default
await page.click('#cloud-eval');

await browser.close();
const failed = results.filter(r => !r.ok).length;
console.log(failed === 0 ? `ALL CLOUD HYBRID TESTS PASS (${results.length})` : `${failed} CLOUD HYBRID TEST(S) FAILED`);
process.exit(failed === 0 ? 0 : 1);
