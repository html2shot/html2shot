// Benchmark: how close each library's screenshot is to the browser's own rendering, and how long it takes.
// For every test page, the browser's real screenshot of #target is the reference. Each library's output is
// compared pixel by pixel (a pixel matches when no colour channel differs by more than 48 of 255).
//
//   node bench/run.mjs                  all browsers, all libraries
//   node bench/run.mjs chromium html2shot
import { writeFileSync } from 'node:fs';
import { chromium, webkit, firefox } from 'playwright-core';
import { fixtures } from './fixtures.mjs';
import { libraries, serve } from './server.mjs';

const [browserArg, libArg] = process.argv.slice(2);
const BROWSERS = { chromium, webkit, firefox };
const libs = await libraries();

/** Runs in the page: compares a library's canvas with the reference screenshot. Returns % of matching pixels. */
function compare({ reference }) {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const w = img.width;
      const h = img.height;
      const a = document.createElement('canvas');
      a.width = w;
      a.height = h;
      const actx = a.getContext('2d');
      actx.drawImage(img, 0, 0);
      const b = document.createElement('canvas');
      b.width = w;
      b.height = h;
      const bctx = b.getContext('2d');
      bctx.fillStyle = '#fff';
      bctx.fillRect(0, 0, w, h);
      bctx.drawImage(window.result, 0, 0, w, h);
      const pa = actx.getImageData(0, 0, w, h).data;
      const pb = bctx.getImageData(0, 0, w, h).data;
      let same = 0;
      for (let i = 0; i < pa.length; i += 4) {
        if (Math.max(Math.abs(pa[i] - pb[i]), Math.abs(pa[i + 1] - pb[i + 1]), Math.abs(pa[i + 2] - pb[i + 2])) <= 48)
          same++;
      }
      const sizeOk = Math.abs(window.result.width - w) <= 2 && Math.abs(window.result.height - h) <= 2;
      resolve({ score: (same / (w * h)) * 100, size: `${window.result.width}x${window.result.height}`, sizeOk });
    };
    img.src = reference;
  });
}

const results = [];
for (const [browserName, browserType] of Object.entries(BROWSERS)) {
  if (browserArg && browserArg !== browserName) continue;
  let browser;
  try {
    browser = await browserType.launch();
  } catch {
    console.log(`(skipping ${browserName}: not installed)`);
    continue;
  }
  console.log(`\n${browserName}`);
  // Warm up the browser (font caches, first paint) so the first library measured isn't penalised.
  {
    const context = await browser.newContext({ viewport: { width: 700, height: 900 }, deviceScaleFactor: 1 });
    await serve(context);
    const page = await context.newPage();
    for (const index of fixtures.keys()) {
      await page.goto(`https://site.test/${index}`);
      await page.evaluate(() => document.fonts.ready);
      await page.locator('#target').screenshot();
    }
    await context.close();
  }
  for (const [index, fixture] of fixtures.entries()) {
    for (const [name, script] of Object.entries(libs)) {
      if (libArg && libArg !== name) continue;
      const context = await browser.newContext({ viewport: { width: 700, height: 900 }, deviceScaleFactor: 1 });
      await serve(context);
      const page = await context.newPage();
      const row = { browser: browserName, fixture: fixture.name, library: name };
      try {
        await page.goto(`https://site.test/${index}`);
        await page.evaluate(() => document.fonts.ready);
        await page.waitForTimeout(100);
        const reference = `data:image/png;base64,${(await page.locator('#target').screenshot()).toString('base64')}`;
        await page.addScriptTag({ content: script });
        const ms = await page.evaluate(async () => {
          const start = performance.now();
          window.result = await Promise.race([
            window.capture(document.getElementById('target')),
            new Promise((_, reject) => setTimeout(() => reject(new Error('timeout after 20 s')), 20000)),
          ]);
          return performance.now() - start;
        });
        Object.assign(row, await page.evaluate(compare, { reference }), { ms: Math.round(ms) });
      } catch (error) {
        Object.assign(row, { score: 0, ms: null, error: error.message.split('\n')[0].slice(0, 120) });
      }
      results.push(row);
      console.log(
        `  ${fixture.name.padEnd(46)} ${name.padEnd(18)} ${row.score.toFixed(1).padStart(5)}%  ${String(row.ms ?? '-').padStart(5)} ms${row.sizeOk === false ? `  size ${row.size}` : ''}${row.error ? `  ${row.error}` : ''}`,
      );
      await context.close();
    }
  }
  await browser.close();
}

writeFileSync(new URL('results.json', import.meta.url), JSON.stringify(results, null, 2) + '\n');

// Summary: average score and median time per library and browser.
const summary = {};
for (const r of results) {
  const key = `${r.browser}|${r.library}`;
  (summary[key] ??= []).push(r);
}
console.log('\nAverage match (higher is better) and median time');
for (const [key, rows] of Object.entries(summary)) {
  const [b, l] = key.split('|');
  const avg = rows.reduce((s, r) => s + r.score, 0) / rows.length;
  const times = rows
    .map((r) => r.ms)
    .filter((t) => t !== null)
    .sort((a, c) => a - c);
  const median = times.length ? times[Math.floor(times.length / 2)] : '-';
  const failed = rows.filter((r) => r.error).length;
  console.log(
    `  ${b.padEnd(9)} ${l.padEnd(18)} ${avg.toFixed(1).padStart(5)}%  median ${String(median).padStart(5)} ms${failed ? `  (${failed} failed)` : ''}`,
  );
}
