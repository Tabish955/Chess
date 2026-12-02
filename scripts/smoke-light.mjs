/* One-off: capture the light theme for visual QA. */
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
await page.goto('http://127.0.0.1:5173', { waitUntil: 'networkidle2', timeout: 60000 });
await new Promise(r => setTimeout(r, 1500));
await page.click('#theme-light');
await new Promise(r => setTimeout(r, 800));
await page.screenshot({ path: new URL('./shots/07-light.png', import.meta.url).pathname });
console.log('light screenshot saved');
await browser.close();
process.exit(0);
