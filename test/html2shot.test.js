// Unit tests for the parts that don't need a real browser. Rendering is tested in real browsers
// (test/browser/run.mjs) and measured against other libraries (bench/run.mjs).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { afterEach, describe, it } from 'node:test';
import html2shot, { toPng } from '../dist/index.js';
import {
  clearCache,
  coversText,
  cssUrls,
  embed,
  embedCss,
  familyNames,
  fontCss,
  parseUnicodeRange,
  pickFontSource,
  TRANSPARENT,
} from '../dist/resources.js';

const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
  clearCache();
});

/** A fake fetch: maps URLs to [status, body]; records requests. */
function fakeFetch(routes) {
  const requests = [];
  globalThis.fetch = async (url) => {
    requests.push(url);
    const route = routes[url];
    if (!route) throw new TypeError('Failed to fetch');
    const [status, body, type = 'image/png'] = route;
    return new Response(body, { status, headers: { 'content-type': type } });
  };
  return requests;
}
const options = (extra = {}) => ({ timeout: 1000, placeholder: TRANSPARENT, ...extra });

describe('unicode ranges', () => {
  it('parses single code points, ranges and wildcards', () => {
    assert.deepEqual(parseUnicodeRange('U+0000-00FF, U+0131, u+4??'), [
      [0, 255],
      [0x131, 0x131],
      [0x400, 0x4ff],
    ]);
  });

  it('checks whether any character used falls inside', () => {
    const latin = new Set([...'Hello'].map((c) => c.codePointAt(0)));
    const cyrillic = new Set([...'Привет'].map((c) => c.codePointAt(0)));
    assert.equal(coversText('U+0000-00FF', latin), true);
    assert.equal(coversText('U+0400-045F', latin), false);
    assert.equal(coversText('U+0400-045F', cyrillic), true);
    assert.equal(coversText('', latin), true, 'no range: covers everything');
  });
});

describe('fonts', () => {
  it('splits font-family lists into lowercase names without quotes', () => {
    assert.deepEqual(familyNames(`"Inter Var", 'Segoe UI', sans-serif`), ['inter var', 'segoe ui', 'sans-serif']);
  });

  it('picks the woff2 source, else the first url', () => {
    assert.deepEqual(pickFontSource(`url(a.woff) format("woff"), url("b.woff2") format("woff2")`), {
      url: 'b.woff2',
      format: 'woff2',
    });
    assert.equal(pickFontSource(`local(Inter), url(c.woff2?v=1)`).url, 'c.woff2?v=1');
    assert.equal(pickFontSource(`url(d.ttf) format('truetype')`).url, 'd.ttf');
    assert.equal(pickFontSource('local(Arial)'), undefined);
  });
});

describe('embedding resources', () => {
  it('fetches a URL once and returns a data URL', async () => {
    const requests = fakeFetch({ 'https://x.test/a.png': [200, 'PNG'] });
    const first = await embed('https://x.test/a.png', options());
    const second = await embed('https://x.test/a.png', options());
    assert.equal(first, `data:image/png;base64,${Buffer.from('PNG').toString('base64')}`);
    assert.equal(second, first);
    assert.equal(requests.length, 1, 'cached');
    assert.equal(await embed('data:image/gif;base64,AA', options()), 'data:image/gif;base64,AA');
  });

  it('falls back to the placeholder and reports the error', async () => {
    fakeFetch({ 'https://x.test/404.png': [404, ''] });
    const errors = [];
    const data = await embed('https://x.test/404.png', options({ onError: (url) => errors.push(url) }));
    assert.equal(data, TRANSPARENT);
    assert.deepEqual(errors, ['https://x.test/404.png']);
  });

  it('retries through the proxy for images without CORS, and forgets failures', async () => {
    const requests = fakeFetch({ 'https://proxy.test/?u=https%3A%2F%2Fno.test%2Fb.png': [200, 'B'] });
    const data = await embed('https://no.test/b.png', options({ proxy: 'https://proxy.test/?u=' }));
    assert.match(data, /^data:image\/png;base64,/);
    assert.equal(requests.length, 2);
    fakeFetch({});
    assert.equal(await embed('https://gone.test/c.png', options()), TRANSPARENT);
    const retry = fakeFetch({ 'https://gone.test/c.png': [200, 'C'] });
    assert.match(await embed('https://gone.test/c.png', options()), /^data:/, 'a failure is not cached');
    assert.equal(retry.length, 1);
  });

  it('gives up after the timeout', async () => {
    globalThis.fetch = (url, { signal }) =>
      new Promise((_, reject) => signal.addEventListener('abort', () => reject(new Error('aborted'))));
    assert.equal(await embed('https://slow.test/x.png', options({ timeout: 20 })), TRANSPARENT);
  });

  it('replaces url() in CSS, resolving relative URLs and keeping same-page fragments', async () => {
    fakeFetch({
      'https://site.test/img/bg.png': [200, 'BG'],
      'https://cdn.test/i.svg': [200, '<svg/>', 'image/svg+xml'],
    });
    assert.deepEqual(cssUrls(`a{background:url("x.png")} b{mask:url(y.svg)}`), ['x.png', 'y.svg']);
    const css = await embedCss(
      `.a{background-image:url("img/bg.png"), url(https://cdn.test/i.svg)}.b{fill:url(#g)}.c{fill:url("https://site.test/page#grad")}.d{background:url(data:image/gif;base64,AA)}`,
      'https://site.test/page',
      options(),
    );
    assert.match(css, /url\("data:image\/png;base64,[^"]+"\), url\("data:image\/svg\+xml;base64,/);
    assert.match(css, /\.b\{fill:url\("#g"\)\}/);
    assert.match(css, /\.c\{fill:url\("#grad"\)\}/, 'a link to an element on the same page stays a reference');
    assert.match(css, /\.d\{background:url\("data:image\/gif;base64,AA"\)\}/);
    assert.equal(await embedCss('a{color:red}', 'https://site.test/', options()), 'a{color:red}');
  });
});

describe('font embedding', () => {
  /** A fake @font-face rule. */
  const face = (descriptors) => ({
    type: 5,
    style: { getPropertyValue: (name) => descriptors[name] ?? '' },
  });
  const latin = new Set([...'Hello'].map((c) => c.codePointAt(0)));

  it('embeds only the faces whose family is used and whose range covers the text', async () => {
    const requests = fakeFetch({
      'https://site.test/fonts/inter-latin.woff2': [200, 'L', 'font/woff2'],
      'https://site.test/fonts/inter-cyrillic.woff2': [200, 'C', 'font/woff2'],
    });
    const media = {
      cssRules: [
        face({
          'font-family': 'Inter',
          src: 'url(fonts/inter-latin.woff2) format("woff2")',
          'font-weight': '400',
          'unicode-range': 'U+0000-00FF',
        }),
      ],
    };
    const doc = {
      baseURI: 'https://site.test/page',
      styleSheets: [
        {
          href: null,
          cssRules: [
            media,
            face({ 'font-family': '"Inter"', src: 'url(fonts/inter-cyrillic.woff2)', 'unicode-range': 'U+0400-045F' }),
            face({ 'font-family': 'Unused', src: 'url(fonts/unused.woff2)' }),
            face({ 'font-family': 'Inter', src: 'local(Inter)' }),
            { type: 1 },
          ],
        },
      ],
    };
    const css = await fontCss([doc], new Set(['inter']), latin, options());
    assert.equal((css.match(/@font-face/g) || []).length, 1);
    assert.match(
      css,
      /font-family:Inter;font-weight:400;unicode-range:U\+0000-00FF;src:url\("data:font\/woff2;base64,[^"]+"\) format\("woff2"\);font-display:block;/,
    );
    assert.deepEqual(requests, ['https://site.test/fonts/inter-latin.woff2']);
  });

  it('follows @import, skips fonts that fail, and reports unreadable cross-origin sheets', async () => {
    fakeFetch({ 'https://cdn.test/a.woff2': [200, 'A', 'font/woff2'] });
    const errors = [];
    const imported = {
      href: 'https://cdn.test/fonts.css',
      cssRules: [
        face({ 'font-family': 'A', src: 'url(a.woff2)' }),
        face({ 'font-family': 'A', src: 'url(missing.woff2)' }),
      ],
    };
    const blocked = {
      href: 'https://other.test/x.css',
      get cssRules() {
        throw new Error('SecurityError');
      },
    };
    const doc = {
      baseURI: 'https://site.test/',
      styleSheets: [
        { href: null, cssRules: [{ type: 3, styleSheet: imported }] },
        blocked,
        {
          href: null,
          get cssRules() {
            throw new Error('no');
          },
        },
      ],
    };
    const css = await fontCss([doc], new Set(['a']), latin, options({ onError: (url) => errors.push(url) }));
    assert.equal((css.match(/@font-face/g) || []).length, 1, 'the missing font is skipped');
    assert.ok(errors.includes('https://other.test/x.css'), 'cross-origin sheet without CORS is reported');
  });
});

describe('outside the browser', () => {
  it('rejects with a clear message during server-side rendering', async () => {
    await assert.rejects(toPng({}), /runs in the browser/);
    await assert.rejects(html2shot({}), /runs in the browser/);
  });

  it('the classic script build defines window.html2shot (and html2canvas when asked)', () => {
    const code = readFileSync(new URL('../dist/html2shot.global.js', import.meta.url), 'utf8');
    for (const attribute of [undefined, '']) {
      const window = {};
      const document = { currentScript: { dataset: attribute === undefined ? {} : { html2canvas: attribute } } };
      new Function('window', 'document', code)(window, document);
      assert.equal(typeof window.html2shot, 'function');
      assert.equal(typeof window.html2shot.toPng, 'function');
      assert.equal(window.html2canvas, attribute === undefined ? undefined : window.html2shot);
    }
  });

  it('docs/ has the current classic build (run `npm run docs` after changing src/)', () => {
    const docs = readFileSync(new URL('../docs/html2shot.global.js', import.meta.url), 'utf8');
    const dist = readFileSync(new URL('../dist/html2shot.global.js', import.meta.url), 'utf8');
    assert.equal(docs, dist);
  });
});
