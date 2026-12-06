// Real-browser tests: html2shot's screenshots compared pixel by pixel with the browser's own rendering of every
// benchmark page, and the API (options, output formats, the html2canvas-compatible default export).
// Run with `npm run test:browser`. Chromium and WebKit, and Firefox when installed (CI runs all three).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { chromium, firefox, webkit } from 'playwright-core';
import { fixtures } from '../../bench/fixtures.mjs';
import { serve } from '../../bench/server.mjs';

const GLOBAL = readFileSync(new URL('../../dist/html2shot.global.js', import.meta.url), 'utf8');

/** Minimum match per browser. Text anti-aliasing differs between the screen and a canvas, so 100% isn't possible. */
const MIN_MATCH = { chromium: 95, webkit: 92, firefox: 90 };

let failures = 0;
async function test(name, fn) {
  try {
    await fn();
    console.log(`  ✔ ${name}`);
  } catch (error) {
    failures++;
    console.log(`  ✖ ${name}\n    ${error.message.split('\n').join('\n    ')}`);
  }
}

/** Runs in the page: % of pixels of `canvas` (on white) matching the reference PNG. */
function match({ reference }) {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const { width: w, height: h } = img;
      const read = (source, white) => {
        const c = document.createElement('canvas');
        c.width = w;
        c.height = h;
        const ctx = c.getContext('2d');
        if (white) {
          ctx.fillStyle = '#fff';
          ctx.fillRect(0, 0, w, h);
        }
        ctx.drawImage(source, 0, 0, w, h);
        return ctx.getImageData(0, 0, w, h).data;
      };
      const a = read(img);
      const b = read(window.shot, true);
      let same = 0;
      for (let i = 0; i < a.length; i += 4) {
        if (Math.max(Math.abs(a[i] - b[i]), Math.abs(a[i + 1] - b[i + 1]), Math.abs(a[i + 2] - b[i + 2])) <= 48) same++;
      }
      resolve((same / (w * h)) * 100);
    };
    img.src = reference;
  });
}

async function open(browser, path) {
  const context = await browser.newContext({ viewport: { width: 700, height: 900 }, deviceScaleFactor: 1 });
  await serve(context);
  const page = await context.newPage();
  await page.goto(`https://site.test/${path}`);
  await page.evaluate(() => document.fonts.ready);
  return { context, page };
}

for (const [name, type] of Object.entries({ chromium, webkit, firefox })) {
  let browser;
  try {
    browser = await type.launch();
  } catch {
    if (name === 'firefox') continue; // optional locally
    throw new Error(`${name} is not installed: npx playwright-core install ${name}`);
  }
  console.log(name);

  for (const [index, fixture] of fixtures.entries()) {
    await test(`looks like the page: ${fixture.name}`, async () => {
      const { context, page } = await open(browser, index);
      const reference = `data:image/png;base64,${(await page.locator('#target').screenshot()).toString('base64')}`;
      await page.addScriptTag({ content: GLOBAL });
      await page.evaluate(
        async () => (window.shot = await html2shot.toCanvas(document.getElementById('target'), { scale: 1 })),
      );
      const score = await page.evaluate(match, { reference });
      await context.close();
      assert.ok(score >= MIN_MATCH[name], `${score.toFixed(1)}% of pixels match (minimum ${MIN_MATCH[name]}%)`);
    });
  }

  const { context, page } = await open(browser, 'api');
  await page.addScriptTag({ content: GLOBAL });
  /** Reads the colour of a pixel of a canvas made by `code` (run in the page, `box` is #box). */
  const pixel = (code, x, y) =>
    page.evaluate(
      async ({ code, x, y }) => {
        const box = document.getElementById('box');
        const canvas = await new Function('box', `return (${code})`)(box);
        return [...canvas.getContext('2d').getImageData(x, y, 1, 1).data];
      },
      { code, x, y },
    );
  const RED = [255, 0, 0, 255];
  const BLUE = [0, 0, 255, 255];
  const WHITE = [255, 255, 255, 255];
  const CLEAR = [0, 0, 0, 0];

  await test('html2shot(el) is html2canvas-compatible: a canvas with a white background', async () => {
    assert.deepEqual(await pixel('html2shot(box, { scale: 1 })', 1, 1), WHITE, 'rounded corner on white');
    assert.deepEqual(await pixel('html2shot(box, { scale: 1 })', 50, 25), BLUE);
    assert.deepEqual(await pixel('html2shot(box, { scale: 1, backgroundColor: null })', 1, 1), CLEAR);
  });

  await test('toCanvas is transparent by default, and draws at its own size without margins', async () => {
    assert.deepEqual(await pixel('html2shot.toCanvas(box, { scale: 1 })', 1, 1), CLEAR);
    assert.deepEqual(await pixel('html2shot.toCanvas(box, { scale: 1 })', 25, 25), RED);
    const size = await page.evaluate(async () => {
      const c = await html2shot.toCanvas(document.getElementById('box'), { scale: 1 });
      return [c.width, c.height];
    });
    assert.deepEqual(size, [100, 50]);
  });

  await test('scale, width and height', async () => {
    const sizes = await page.evaluate(async () => {
      const box = document.getElementById('box');
      const a = await html2shot.toCanvas(box, { scale: 2 });
      const b = await html2shot.toCanvas(box, { scale: 1, width: 60, height: 30 });
      return [a.width, a.height, b.width, b.height];
    });
    assert.deepEqual(sizes, [200, 100, 60, 30]);
  });

  await test('filter and ignoreElements leave elements out; onclone and style change the copy', async () => {
    assert.deepEqual(
      await pixel(`html2shot.toCanvas(box, { scale: 1, filter: (e) => e.id !== 'child' })`, 50, 25),
      RED,
    );
    assert.deepEqual(
      await pixel(`html2shot.toCanvas(box, { scale: 1, ignoreElements: (e) => e.id === 'child' })`, 50, 25),
      RED,
    );
    assert.deepEqual(
      await pixel(
        `html2shot.toCanvas(box, { scale: 1, onclone: (doc, el) => { el.firstElementChild.style.background = 'rgb(0,255,0)'; } })`,
        50,
        25,
      ),
      [0, 255, 0, 255],
    );
    assert.deepEqual(await pixel(`html2shot.toCanvas(box, { scale: 1, style: { borderRadius: '0' } })`, 1, 1), RED);
  });

  await test('draws into a given canvas (html2canvas option)', async () => {
    const same = await page.evaluate(async () => {
      const canvas = document.createElement('canvas');
      return (await html2shot(document.getElementById('box'), { canvas, scale: 1 })) === canvas;
    });
    assert.equal(same, true);
  });

  await test('every output format', async () => {
    const out = await page.evaluate(async () => {
      const box = document.getElementById('box');
      const blob = await html2shot.toBlob(box, { scale: 1 });
      const jpegBlob = await html2shot.toBlob(box, { scale: 1, type: 'image/jpeg' });
      return {
        png: (await html2shot.toPng(box)).slice(0, 22),
        jpeg: (await html2shot.toJpeg(box)).slice(0, 23),
        webp: (await html2shot.toWebp(box)).slice(0, 15),
        svg: (await html2shot.toSvg(box)).slice(0, 27),
        dataUrl: (await html2shot.toDataUrl(box, { type: 'image/jpeg', quality: 0.5 })).slice(0, 23),
        blob: [blob.type, blob.size > 100],
        jpegBlob: jpegBlob.type,
      };
    });
    assert.equal(out.png, 'data:image/png;base64,');
    assert.equal(out.jpeg, 'data:image/jpeg;base64,');
    assert.match(out.webp, /^data:image\/(webp|png)/);
    assert.equal(out.svg, 'data:image/svg+xml;charset=');
    assert.equal(out.dataUrl, 'data:image/jpeg;base64,');
    assert.deepEqual(out.blob, ['image/png', true]);
    assert.equal(out.jpegBlob, 'image/jpeg');
  });

  await test('reports images that cannot be loaded, and still draws the rest', async () => {
    const result = await page.evaluate(async () => {
      const failed = [];
      const canvas = await html2shot.toCanvas(document.getElementById('box'), {
        scale: 1,
        onError: (url) => failed.push(url),
      });
      return { failed, red: [...canvas.getContext('2d').getImageData(25, 25, 1, 1).data] };
    });
    assert.ok(
      result.failed.some((url) => url.endsWith('/missing.png')),
      JSON.stringify(result.failed),
    );
    assert.deepEqual(result.red, RED);
  });

  await test('leaves the page exactly as it was', async () => {
    const [before, after] = await page.evaluate(async () => {
      const snapshot = () => document.documentElement.outerHTML;
      const before = snapshot();
      await html2shot.toPng(document.getElementById('box'));
      return [before, snapshot()];
    });
    assert.equal(after, before);
  });

  await context.close();
  await browser.close();
}

if (failures) {
  console.log(`\n${failures} failed`);
  process.exit(1);
}
console.log('\nall passed');
