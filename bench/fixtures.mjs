// Test pages for the benchmark and the browser tests. Each page has a #target element to screenshot.
// Pages are served from https://site.test/, with a cross-origin CDN at https://cdn.test/ (CORS allowed).

const FONTS = `
@font-face { font-family: 'Inter'; font-weight: 400; src: url(/fonts/inter-latin-400-normal.woff2) format('woff2'); unicode-range: U+0000-00FF; }
@font-face { font-family: 'Inter'; font-weight: 700; src: url(/fonts/inter-latin-700-normal.woff2) format('woff2'); unicode-range: U+0000-00FF; }
@font-face { font-family: 'Inter'; font-weight: 400; src: url(/fonts/inter-cyrillic-400-normal.woff2) format('woff2'); unicode-range: U+0400-045F; }
`;

const BASE = `${FONTS}
body { margin: 20px; background: #fff; font: 16px/1.5 Inter, sans-serif; color: #0f172a; }
#target { width: 560px; padding: 24px; background: #fff; }
`;

export const fixtures = [
  {
    name: 'Text and web fonts',
    css: `h1 { font-size: 34px; font-weight: 700; letter-spacing: -1px; margin: 0 0 8px; }
      p { margin: 0 0 12px; } .shadow { text-shadow: 2px 2px 0 #f59e0b; font-weight: 700; font-size: 22px; }
      .under { text-decoration: underline wavy #e11d48; } .caps { text-transform: uppercase; letter-spacing: 3px; font-size: 13px; color: #64748b; }
      .serif { font-family: Georgia, serif; font-style: italic; }`,
    html: `<p class="caps">Release notes</p><h1>Screenshots that look right</h1>
      <p>The quick brown fox jumps over the lazy dog. <b>Bold Inter</b>, <i>italic</i>, <span class="under">wavy underline</span>, and <span class="serif">a serif aside</span>.</p>
      <p class="shadow">Text with a hard shadow</p><p>Mixed scripts: Привет мир · Ünïcödé · 1234567890</p>`,
  },
  {
    name: 'Cards: flex, grid, shadows, gradients',
    css: `.grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 16px; }
      .card { border-radius: 16px; padding: 16px; background: linear-gradient(135deg, #6366f1, #ec4899); color: #fff; box-shadow: 0 10px 25px rgba(15,23,42,.25); }
      .card:nth-child(2) { background: radial-gradient(circle at 30% 20%, #fde68a, #f97316); }
      .card:nth-child(3) { background: conic-gradient(from 90deg, #22d3ee, #a78bfa, #22d3ee); border: 3px dashed #0f172a; }
      .row { display: flex; justify-content: space-between; align-items: center; margin-top: 20px; padding: 12px 16px; border: 1px solid #e2e8f0; border-radius: 999px; }
      .pill { background: #dcfce7; color: #166534; padding: 2px 10px; border-radius: 999px; font-size: 13px; }
      .big { font-size: 28px; font-weight: 700; } .muted { opacity: .7; font-size: 13px; }`,
    html: `<div class="grid"><div class="card"><div class="muted">Revenue</div><div class="big">$48k</div></div>
      <div class="card"><div class="muted">Users</div><div class="big">1,204</div></div>
      <div class="card"><div class="muted">Uptime</div><div class="big">99.9%</div></div></div>
      <div class="row"><span>Deploy #2841</span><span class="pill">Passed</span></div>`,
  },
  {
    name: 'Pseudo-elements and counters',
    css: `ol { counter-reset: step; list-style: none; padding: 0; } ol li { counter-increment: step; margin: 10px 0; padding-left: 44px; position: relative; }
      ol li::before { content: counter(step); position: absolute; left: 0; top: -2px; width: 30px; height: 30px; border-radius: 50%; background: #4338ca; color: #fff; text-align: center; line-height: 30px; font-weight: 700; }
      .quote::before { content: '“'; font-size: 60px; color: #f43f5e; line-height: 0; vertical-align: -24px; margin-right: 6px; }
      .quote::after { content: ' — ' attr(data-who); color: #64748b; }
      .badge::after { content: 'NEW'; margin-left: 8px; background: #fef3c7; color: #92400e; font-size: 11px; padding: 2px 6px; border-radius: 4px; font-weight: 700; }
      ul.check { padding-left: 22px; } ul.check li::marker { color: #16a34a; content: '✓  '; }`,
    html: `<ol><li>Install the package</li><li>Import it</li><li>Take a screenshot</li></ol>
      <p class="quote" data-who="A happy user">It just works.</p><p class="badge">Dark mode</p>
      <ul class="check"><li>Fast</li><li>Accurate</li></ul>`,
  },
  {
    name: 'Images: same-origin, CORS, srcset, backgrounds',
    css: `.imgs { display: flex; gap: 12px; } .imgs img { width: 160px; height: 110px; border-radius: 12px; object-fit: cover; }
      .bg { margin-top: 14px; height: 90px; border-radius: 12px; background: url(/img/photo.png) center / cover, #ddd; display: flex; align-items: flex-end; padding: 10px; color: #fff; font-weight: 700; text-shadow: 0 1px 3px #000; }
      .icon { width: 40px; height: 40px; vertical-align: middle; }`,
    html: `<div class="imgs"><img src="/img/photo.png" alt=""><img src="https://cdn.test/photo.png" alt="">
      <img src="/img/photo.png" srcset="/img/photo.png 1x, /img/photo2.png 2x" alt=""></div>
      <div class="bg">Background image</div><p><img class="icon" src="/img/icon.svg" alt=""> An SVG image</p>`,
  },
  {
    name: 'Form controls with typed values',
    css: `label { display: block; margin: 8px 0 2px; font-size: 13px; color: #475569; }
      input[type=text], select, textarea { font: inherit; padding: 8px 10px; border: 1px solid #cbd5e1; border-radius: 8px; width: 260px; box-sizing: border-box; }
      textarea { height: 64px; } .inline { display: flex; gap: 16px; align-items: center; margin-top: 10px; }
      button { font: inherit; background: #4338ca; color: #fff; border: 0; padding: 8px 16px; border-radius: 8px; }`,
    html: `<label>Name</label><input type="text" id="name"><label>Email</label><input type="text" placeholder="you@example.com">
      <label>Plan</label><select id="plan"><option>Free</option><option>Pro</option><option>Team</option></select>
      <label>Message</label><textarea id="msg"></textarea>
      <div class="inline"><label><input type="checkbox" id="agree"> I agree</label><label><input type="radio" name="r"> A</label><label><input type="radio" name="r" id="rb"> B</label><input type="range" id="range"><button>Send</button></div>`,
    script: `document.getElementById('name').value = 'Ada Lovelace'; document.getElementById('plan').value = 'Team';
      document.getElementById('msg').value = 'Typed text\\non two lines'; document.getElementById('agree').checked = true;
      document.getElementById('rb').checked = true; document.getElementById('range').value = 80;`,
  },
  {
    name: 'SVG: gradients and icon sprites',
    css: `.icons { display: flex; gap: 16px; align-items: center; } .icons svg { width: 48px; height: 48px; } .ic { color: #e11d48; fill: currentColor; }`,
    before: `<svg style="display:none" xmlns="http://www.w3.org/2000/svg"><symbol id="star" viewBox="0 0 24 24"><path d="M12 2l3 7h7l-5.5 4.5L18 21l-6-4-6 4 1.5-7.5L2 9h7z"/></symbol>
      <linearGradient id="sun" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#facc15"/><stop offset="1" stop-color="#f97316"/></linearGradient></svg>`,
    html: `<div class="icons"><svg viewBox="0 0 100 100"><defs><linearGradient id="g1"><stop offset="0" stop-color="#22d3ee"/><stop offset="1" stop-color="#6366f1"/></linearGradient></defs><circle cx="50" cy="50" r="45" fill="url(#g1)"/></svg>
      <svg class="ic"><use href="#star"/></svg><svg viewBox="0 0 24 24"><use href="#star" fill="url(#sun)"/></svg>
      <svg viewBox="0 0 120 40" style="width:120px"><text x="0" y="30" font-size="28" font-weight="700" fill="none" stroke="#0f172a" stroke-width="1.5">SVG</text></svg></div>`,
  },
  {
    name: 'Canvas drawn by script',
    css: `canvas { border-radius: 12px; display: block; }`,
    html: `<canvas id="c" width="500" height="160"></canvas>`,
    script: `const c = document.getElementById('c').getContext('2d'); const g = c.createLinearGradient(0,0,500,0); g.addColorStop(0,'#0ea5e9'); g.addColorStop(1,'#a855f7');
      c.fillStyle = g; c.fillRect(0,0,500,160); c.fillStyle = '#fff'; c.font = 'bold 36px sans-serif'; c.fillText('Chart', 24, 60);
      c.strokeStyle = '#fde047'; c.lineWidth = 4; c.beginPath(); [20,90,60,40,110,70,160,30,210,80,260,50,310,100,360,45,410,75,460,35].forEach((v,i,a)=>{ if(i%2) return; i? c.lineTo(v,a[i+1]+40) : c.moveTo(v,a[i+1]+40); }); c.stroke();`,
  },
  {
    name: 'Transforms, filters, clip-path, blend modes',
    css: `.row { display: flex; gap: 20px; align-items: center; height: 140px; } .box { width: 90px; height: 90px; border-radius: 14px; background: linear-gradient(#f43f5e, #f59e0b); }
      .r { transform: rotate(12deg); } .s { transform: skewX(-12deg) scale(.9); } .f { filter: grayscale(1) contrast(1.4); } .b { filter: blur(3px) drop-shadow(0 4px 6px #000); }
      .c { clip-path: polygon(50% 0, 100% 100%, 0 100%); } .m { background: #22d3ee; mix-blend-mode: multiply; margin-left: -60px; } .o { opacity: .45; }`,
    html: `<div class="row"><div class="box r"></div><div class="box s"></div><div class="box f"></div><div class="box b"></div></div>
      <div class="row"><div class="box c"></div><div class="box"></div><div class="box m"></div><div class="box o"></div></div>`,
  },
  {
    name: 'Scrolled containers',
    css: `.list { height: 150px; overflow: auto; border: 1px solid #e2e8f0; border-radius: 10px; } .list div { padding: 8px 12px; border-bottom: 1px solid #f1f5f9; }
      .h { display: flex; gap: 10px; overflow-x: auto; margin-top: 14px; } .h span { flex: none; width: 110px; padding: 18px 0; text-align: center; background: #eef2ff; border-radius: 10px; }`,
    html: `<div class="list" id="list">${Array.from({ length: 20 }, (_, i) => `<div>Row ${i + 1}</div>`).join('')}</div>
      <div class="h" id="h">${Array.from({ length: 10 }, (_, i) => `<span>Item ${i + 1}</span>`).join('')}</div>`,
    script: `document.getElementById('list').scrollTop = 160; document.getElementById('h').scrollLeft = 240;`,
  },
  {
    name: 'Shadow DOM and slots',
    css: `my-card { display: block; margin-bottom: 12px; }`,
    html: `<my-card><span slot="title">Shadow title</span>Slotted body text from the light DOM.</my-card><my-card><span slot="title">Second card</span>Styles live inside the shadow root.</my-card>`,
    script: `customElements.define('my-card', class extends HTMLElement { constructor() { super(); this.attachShadow({ mode: 'open' }).innerHTML =
      '<style>:host{border:2px solid #a855f7;border-radius:12px}.t{background:#a855f7;color:#fff;padding:8px 12px;font-weight:700}.b{padding:10px 12px;color:#581c87}</style><div class="t"><slot name="title"></slot></div><div class="b"><slot></slot></div>'; } });`,
  },
  {
    name: 'Tables, ellipsis, line clamp',
    css: `table { border-collapse: collapse; width: 100%; } th, td { border: 1px solid #cbd5e1; padding: 6px 10px; text-align: left; } th { background: #f1f5f9; }
      tr:nth-child(even) td { background: #f8fafc; } .ell { max-width: 160px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      .clamp { display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; margin-top: 12px; width: 360px; }`,
    html: `<table><tr><th>Name</th><th>Description</th><th>Price</th></tr><tr><td>Starter</td><td class="ell">A very long description that will be cut off with an ellipsis</td><td>$9</td></tr>
      <tr><td>Pro</td><td class="ell">Short</td><td>$29</td></tr><tr><td>Team</td><td class="ell">Another long description to truncate here</td><td>$99</td></tr></table>
      <p class="clamp">This paragraph is clamped to two lines with -webkit-line-clamp, so the rest of this long sentence should disappear behind an ellipsis at the end of line two, never shown.</p>`,
  },
  {
    name: 'CSS variables, dark theme, color-mix',
    css: `#target { --bg: #0f172a; --fg: #e2e8f0; --accent: #38bdf8; background: var(--bg); color: var(--fg); }
      .tile { padding: 14px; border-radius: 12px; background: color-mix(in srgb, var(--accent) 20%, var(--bg)); border: 1px solid color-mix(in srgb, var(--accent) 50%, transparent); margin-bottom: 10px; }
      .tile b { color: var(--accent); } .bar { height: 10px; border-radius: 5px; background: linear-gradient(90deg, var(--accent), #a78bfa); width: 70%; }`,
    html: `<div class="tile"><b>Dark mode</b> built with CSS variables.</div><div class="tile">color-mix() backgrounds and borders.</div><div class="bar"></div>`,
  },
  {
    name: 'Gradient text, masks, border-image, outlines',
    css: `.grad { font-size: 40px; font-weight: 700; background: linear-gradient(90deg, #6366f1, #ec4899, #f59e0b); -webkit-background-clip: text; background-clip: text; color: transparent; margin: 0 0 12px; }
      .row { display: flex; gap: 20px; align-items: center; } .mask { width: 160px; height: 100px; background: url(/img/photo.png) center / cover; -webkit-mask-image: linear-gradient(to right, #000, transparent); mask-image: linear-gradient(to right, #000, transparent); }
      .bi { padding: 12px 18px; border: 8px solid; border-image: linear-gradient(45deg, #22d3ee, #a855f7) 1; }
      .out { padding: 10px 16px; outline: 3px dashed #f43f5e; outline-offset: 4px; border-radius: 8px; box-shadow: inset 0 0 0 4px #fde68a, inset 0 6px 12px rgba(0,0,0,.2); }`,
    html: `<p class="grad">Gradient headline</p><div class="row"><div class="mask"></div><div class="bi">Border image</div><div class="out">Outline + inset</div></div>`,
  },
  {
    name: 'Pseudo images, drop caps, markers',
    css: `.ok::before { content: url(/img/icon.svg); display: inline-block; width: 24px; height: 24px; vertical-align: middle; margin-right: 8px; }
      .drop::first-letter { float: left; font-size: 56px; line-height: 48px; font-weight: 700; color: #4338ca; margin: 4px 8px 0 0; }
      ul.star { list-style-image: url(/img/icon.svg); } ol.custom li::marker { color: #e11d48; font-weight: 700; content: counter(list-item) ') '; }`,
    html: `<p class="ok">Icon from a pseudo-element</p><p class="drop">Drop caps are drawn with ::first-letter. The first letter of this paragraph should be large, purple and float to the left of the text.</p>
      <ul class="star"><li>Image bullets</li><li>From list-style-image</li></ul><ol class="custom"><li>Red marker</li><li>Custom content</li></ol>`,
  },
  {
    name: 'Iframes, video poster, picture, lazy images',
    css: `.row { display: flex; gap: 14px; align-items: flex-start; } iframe { width: 200px; height: 120px; border: 2px solid #cbd5e1; border-radius: 8px; }
      video, picture img { width: 160px; height: 110px; object-fit: cover; border-radius: 8px; display: block; } .lazy { margin-top: 1400px; width: 120px; height: 80px; display: block; }
      #target { height: 300px; overflow: hidden; }`,
    html: `<div class="row"><iframe srcdoc="<body style='margin:0;font:14px sans-serif;background:#ecfeff;padding:10px'><b style='color:#0e7490'>Iframe content</b><p>Same-origin page</p></body>"></iframe>
      <video poster="/img/photo.png" width="160" height="110"></video>
      <picture><source srcset="/img/photo2.png" media="(min-width: 1px)"><img src="/img/icon.svg" alt=""></picture></div>
      <p>Lazy image below (cropped):</p><img class="lazy" loading="lazy" src="/img/photo.png" alt="">`,
  },
  {
    name: 'Web fonts from a cross-origin stylesheet',
    head: `<link rel="stylesheet" href="https://cdn.test/fonts.css">`,
    css: `.cdn { font-family: 'CDN Sans', sans-serif; font-size: 22px; } .cdn b { font-weight: 700; } .mono { font-family: ui-monospace, monospace; background: #f1f5f9; padding: 8px; border-radius: 6px; }`,
    html: `<p class="cdn">Loaded from another origin, like Google Fonts. <b>Bold too.</b></p><p class="cdn">0123456789 — The quick brown fox.</p><p class="mono">npm install html2shot</p>`,
  },
  {
    name: 'Vertical text, sticky, backdrop-filter, details',
    css: `.row { display: flex; gap: 16px; } .vert { writing-mode: vertical-rl; background: #fef3c7; padding: 10px; border-radius: 8px; font-weight: 700; }
      .glass { position: relative; width: 220px; height: 120px; background: url(/img/photo.png) center / cover; border-radius: 12px; }
      .glass div { position: absolute; inset: 20px; background: rgba(255,255,255,.35); backdrop-filter: blur(6px); border-radius: 10px; display: grid; place-items: center; font-weight: 700; }
      .sticky-wrap { height: 120px; overflow: hidden; border: 1px solid #e2e8f0; } .sticky { position: sticky; top: 0; background: #4338ca; color: #fff; padding: 6px; }
      details { margin-top: 12px; border: 1px solid #e2e8f0; border-radius: 8px; padding: 8px 12px; } summary { font-weight: 700; }`,
    html: `<div class="row"><div class="vert">縦書き Vertical</div><div class="glass"><div>Frosted glass</div></div><div class="sticky-wrap"><div class="sticky">Sticky header</div><p>Content under a sticky header.</p></div></div>
      <details open><summary>Open details</summary>This content is visible because the details element is open.</details>`,
  },
  {
    name: 'Large page (400 rows)',
    css: `.r { display: flex; justify-content: space-between; padding: 4px 8px; border-bottom: 1px solid #f1f5f9; font-size: 13px; } .r:nth-child(odd) { background: #f8fafc; } .r b { color: #4338ca; }`,
    html: Array.from(
      { length: 400 },
      (_, i) => `<div class="r"><span>Order #${10000 + i}</span><b>$${((i * 37) % 500) + 10}.00</b></div>`,
    ).join(''),
  },
];

/** A full page for a fixture. */
export function page(fixture) {
  return `<!doctype html><html><head><meta charset="utf-8"><title>${fixture.name}</title>${fixture.head ?? ''}<style>${BASE}${fixture.css}</style></head>
<body>${fixture.before ?? ''}<div id="target">${fixture.html}</div><script>${fixture.script ?? ''}</script></body></html>`;
}
