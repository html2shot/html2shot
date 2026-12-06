// A fake website for Playwright: pages at https://site.test/, a CORS-enabled CDN at https://cdn.test/,
// test images and the Inter web font, and each screenshot library bundled for the browser.
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { deflateSync } from 'node:zlib';
import { build } from 'esbuild';
import { fixtures, page } from './fixtures.mjs';

const require = createRequire(import.meta.url);
const root = new URL('..', import.meta.url);

/** A colourful test photo as a PNG (no image files in the repo). */
function png(width, height) {
  const raw = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (width * 4 + 1)] = 0;
    for (let x = 0; x < width; x++) {
      const i = y * (width * 4 + 1) + 1 + x * 4;
      raw[i] = (x * 255) / width;
      raw[i + 1] = (y * 255) / height;
      raw[i + 2] = ((x + y) % 40 < 20) * 200 + 55;
      raw[i + 3] = 255;
    }
  }
  const crcTable = Array.from({ length: 256 }, (_, n) => {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
  });
  const crc = (buf) => {
    let c = 0xffffffff;
    for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  const chunk = (type, data) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    const body = Buffer.concat([Buffer.from(type), data]);
    const sum = Buffer.alloc(4);
    sum.writeUInt32BE(crc(body));
    return Buffer.concat([len, body, sum]);
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8;
  header[9] = 6;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

const PHOTO = png(320, 220);
const PHOTO2 = png(640, 440);
const ICON = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40"><circle cx="20" cy="20" r="18" fill="#10b981"/><path d="M12 21l6 6 11-13" stroke="#fff" stroke-width="4" fill="none"/></svg>`;
/** A small page for API tests: a red box with rounded corners, a blue square inside, and a broken image. */
const API_PAGE = `<!doctype html><html><head><meta charset="utf-8"></head><body style="margin:10px">
<div id="box" style="width:100px;height:50px;background:rgb(255,0,0);border-radius:20px;position:relative;margin:7px">
<div id="child" style="position:absolute;left:40px;top:15px;width:20px;height:20px;background:rgb(0,0,255)"></div>
<img id="broken" src="/missing.png" style="width:1px;height:1px;position:absolute"></div></body></html>`;

const font = (name) => readFileSync(require.resolve(`@fontsource/inter/files/${name}`));

const bundle = async (code, resolveDir = root.pathname.replace(/^\/([A-Za-z]:)/, '$1')) =>
  (await build({ stdin: { contents: code, resolveDir }, bundle: true, format: 'iife', write: false, minify: true }))
    .outputFiles[0].text;

/** Each library, as a script that defines `window.capture(element)` returning a canvas at scale 1. */
export async function libraries() {
  const html2shot = readFileSync(new URL('dist/html2shot.global.js', root), 'utf8');
  return {
    html2shot: `${html2shot};window.capture=(el)=>html2shot.toCanvas(el,{scale:1})`,
    snapdom: await bundle(
      `import { snapdom } from '@zumer/snapdom'; window.capture = async (el) => (await snapdom(el, { scale: 1 })).toCanvas();`,
    ),
    'html-to-image': await bundle(
      `import { toCanvas } from 'html-to-image'; window.capture = (el) => toCanvas(el, { pixelRatio: 1 });`,
    ),
    'modern-screenshot': await bundle(
      `import { domToCanvas } from 'modern-screenshot'; window.capture = (el) => domToCanvas(el, { scale: 1 });`,
    ),
    'html2canvas-pro': await bundle(
      `import h from 'html2canvas-pro'; window.capture = (el) => h(el, { scale: 1, useCORS: true, backgroundColor: null, logging: false });`,
    ),
    html2canvas: await bundle(
      `import h from 'html2canvas'; window.capture = (el) => h(el, { scale: 1, useCORS: true, backgroundColor: null, logging: false });`,
    ),
  };
}

/** Routes the fake sites on a Playwright browser context. */
export async function serve(context) {
  await context.route('https://site.test/**', (route) => {
    const path = new URL(route.request().url()).pathname;
    const index = /^\/(\d+)$/.exec(path);
    if (index) return route.fulfill({ contentType: 'text/html', body: page(fixtures[Number(index[1])]) });
    if (path === '/api') return route.fulfill({ contentType: 'text/html', body: API_PAGE });
    if (path === '/img/photo.png') return route.fulfill({ contentType: 'image/png', body: PHOTO });
    if (path === '/img/photo2.png') return route.fulfill({ contentType: 'image/png', body: PHOTO2 });
    if (path === '/img/icon.svg') return route.fulfill({ contentType: 'image/svg+xml', body: ICON });
    if (path.startsWith('/fonts/')) return route.fulfill({ contentType: 'font/woff2', body: font(path.slice(7)) });
    return route.fulfill({ status: 404, body: '' });
  });
  // A font CDN like Google Fonts: a cross-origin stylesheet whose @font-face rules point at cross-origin files.
  const CDN_CSS = `@font-face{font-family:'CDN Sans';font-weight:400;src:url(/f/inter-latin-400-normal.woff2) format('woff2')}
@font-face{font-family:'CDN Sans';font-weight:700;src:url(/f/inter-latin-700-normal.woff2) format('woff2')}
@font-face{font-family:'CDN Sans';font-weight:400;src:url(/f/inter-cyrillic-400-normal.woff2) format('woff2');unicode-range:U+0400-045F}`;
  await context.route('https://cdn.test/**', (route) => {
    const path = new URL(route.request().url()).pathname;
    const headers = { 'Access-Control-Allow-Origin': '*' };
    if (path === '/fonts.css') return route.fulfill({ contentType: 'text/css', body: CDN_CSS, headers });
    if (path.startsWith('/f/')) return route.fulfill({ contentType: 'font/woff2', body: font(path.slice(3)), headers });
    return route.fulfill({ contentType: 'image/png', body: PHOTO, headers });
  });
}
