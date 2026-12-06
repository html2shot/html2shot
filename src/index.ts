/**
 * html2shot: screenshots of any part of a web page, in the browser.
 *
 * ```js
 * import html2shot, { toPng, toBlob } from 'html2shot';
 *
 * const canvas = await html2shot(element);          // same as html2canvas(element)
 * const png = await toPng(element);                 // a data URL
 * const blob = await toBlob(element, { type: 'image/webp' });
 * ```
 *
 * The browser draws the copy itself (through an SVG image), so text, fonts, gradients, shadows, transforms and
 * filters look exactly as they do on the page.
 */
import { cloneElement } from './clone.js';
import { clearCache, embedCss, fontCss, TRANSPARENT, type FetchOptions } from './resources.js';
import { releaseSandbox, SVG } from './styles.js';

export { clearCache } from './resources.js';

export interface Options {
  /** Pixels per CSS pixel. Default: the screen's `devicePixelRatio`. */
  scale?: number;
  /** Fills the background. Default: transparent, except `html2shot()` which uses white like html2canvas. */
  backgroundColor?: string | null;
  /** Size of the screenshot in CSS pixels. Default: the element's size. */
  width?: number;
  height?: number;
  /** Return false to leave an element (and everything inside it) out of the screenshot. */
  filter?: (element: Element) => boolean;
  /** Return true to leave an element out (html2canvas's name for the opposite of `filter`). */
  ignoreElements?: (element: Element) => boolean;
  /** Called with the copy before it is drawn, to change it. The copy has every style inlined. */
  onclone?: (document: Document, element: Element) => void | Promise<void>;
  /** Extra CSS for the screenshot's root element, e.g. `{ borderRadius: '0' }`. */
  style?: Partial<Record<string, string>>;
  /** Embed web fonts. Default `true`. */
  fonts?: boolean;
  /** Milliseconds to wait for each image or font. Default 15000. */
  imageTimeout?: number;
  /** URL prefix for images that don't allow cross-origin requests, e.g. "https://my.site/proxy?url=". */
  proxy?: string;
  /** Shown instead of images that can't be loaded. Default: transparent. */
  placeholder?: string;
  /** Called for every image, font or stylesheet that couldn't be loaded. */
  onError?: (url: string, error: unknown) => void;
  /** Keep embedded images and fonts for the next screenshot. Default `true`. */
  cache?: boolean;
  /** Quality from 0 to 1 for JPEG and WebP. Default 0.92. */
  quality?: number;
  /** Image type for `toBlob` and `toDataUrl`. Default 'image/png'. */
  type?: string;
  /** Draw into this canvas instead of a new one (html2canvas option). */
  canvas?: HTMLCanvasElement;
  /** Accepted for html2canvas compatibility; not needed. */
  useCORS?: boolean;
  allowTaint?: boolean;
  logging?: boolean;
  foreignObjectRendering?: boolean;
  removeContainer?: boolean;
  windowWidth?: number;
  windowHeight?: number;
  scrollX?: number;
  scrollY?: number;
  x?: number;
  y?: number;
}

/** Browsers refuse canvases larger than this; bigger screenshots are scaled down to fit. */
const MAX_SIDE = 16384;
const MAX_AREA = 16384 * 16384;

function assertBrowser(): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    throw new Error('html2shot runs in the browser');
  }
}

function isSafari(): boolean {
  return /^((?!chrome|android|crios|fxios).)*safari/i.test(navigator.userAgent);
}

/** The element's size in CSS pixels, before transforms. */
function sizeOf(el: Element): { width: number; height: number } {
  const doc = el.ownerDocument;
  if (el === doc.documentElement || el === doc.body) {
    const html = doc.documentElement;
    return {
      width: Math.max(html.scrollWidth, el.scrollWidth, html.clientWidth),
      height: Math.max(html.scrollHeight, el.scrollHeight, html.clientHeight),
    };
  }
  const box = el as HTMLElement;
  if (typeof box.offsetWidth === 'number' && (box.offsetWidth || box.offsetHeight)) {
    return { width: box.offsetWidth, height: box.offsetHeight };
  }
  const rect = el.getBoundingClientRect();
  return { width: Math.ceil(rect.width), height: Math.ceil(rect.height) };
}

function cssText(style: Options['style']): string {
  if (!style) return '';
  return Object.entries(style)
    .filter(([, value]) => value !== undefined && value !== '')
    .map(([name, value]) => `${name.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}:${value};`)
    .join('');
}

/** The screenshot as SVG markup, with its size. */
async function render(el: Element, options: Options): Promise<{ svg: string; width: number; height: number }> {
  assertBrowser();
  const doc = el.ownerDocument;
  await doc.fonts?.ready;
  const size = sizeOf(el);
  const width = options.width ?? size.width;
  const height = options.height ?? size.height;
  const position = doc.defaultView!.getComputedStyle(el).position;

  const fetchOptions: FetchOptions = {
    timeout: options.imageTimeout ?? 15000,
    proxy: options.proxy,
    placeholder: options.placeholder ?? TRANSPARENT,
    onError: options.onError,
  };
  // The root is drawn at the top left, at its own size, without its margin or transform.
  const rootCss =
    `margin:0;width:${width}px;height:${height}px;box-sizing:border-box;transform:none;translate:none;` +
    `rotate:none;scale:none;${position === 'absolute' || position === 'fixed' ? 'position:relative;inset:auto;' : ''}` +
    cssText(options.style);
  const { filter, ignoreElements } = options;
  try {
    const result = await cloneElement(el, rootCss, {
      ...fetchOptions,
      filter:
        filter || ignoreElements ? (e) => (!filter || filter(e)) && !(ignoreElements && ignoreElements(e)) : undefined,
      captureFrame: (frameDoc, w, h) =>
        toPng(frameDoc.documentElement, { ...options, width: w, height: h, style: undefined }),
    });
    await options.onclone?.(result.doc, result.clone);

    let css = await embedCss(result.css, doc.baseURI, fetchOptions);
    if (options.fonts !== false) {
      css = (await fontCss(result.docs, result.families, result.codePoints, fetchOptions)) + css;
    }
    // A still image: no animations, transitions or carets.
    css += '*{animation:none!important;transition:none!important;caret-color:transparent!important}';

    const wrap = result.doc.createElement('div');
    const style = result.doc.createElement('style');
    style.textContent = css;
    wrap.append(style, result.clone);
    if (result.defs.length) {
      const holder = result.doc.createElementNS(SVG, 'svg');
      holder.setAttribute('style', 'position:absolute;width:0;height:0;overflow:hidden');
      const defs = result.doc.createElementNS(SVG, 'defs');
      defs.append(...result.defs);
      holder.appendChild(defs);
      wrap.appendChild(holder);
    }
    const xhtml = new XMLSerializer().serializeToString(wrap);
    const svg =
      `<svg xmlns="${SVG}" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">` +
      `<foreignObject x="0" y="0" width="100%" height="100%">${xhtml}</foreignObject></svg>`;
    return { svg, width, height };
  } finally {
    releaseSandbox();
    if (options.cache === false) clearCache();
  }
}

function svgDataUrl(svg: string): string {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

async function loadImage(src: string): Promise<HTMLImageElement> {
  const img = new Image();
  img.decoding = 'sync';
  const loaded = new Promise<void>((resolve, reject) => {
    img.onload = () => resolve();
    img.onerror = () => reject(new Error('html2shot: the screenshot could not be drawn'));
  });
  img.src = src;
  await loaded;
  try {
    await img.decode();
  } catch {
    // already loaded; decode() can fail for large SVGs in some browsers without the image being broken
  }
  return img;
}

const nextFrame = () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));

/** The screenshot as SVG (a data URL). Vector text and shapes; images embedded. */
export async function toSvg(element: Element, options: Options = {}): Promise<string> {
  return svgDataUrl((await render(element, options)).svg);
}

/** The screenshot drawn on a canvas. */
export async function toCanvas(element: Element, options: Options = {}): Promise<HTMLCanvasElement> {
  const { svg, width, height } = await render(element, options);
  const img = await loadImage(svgDataUrl(svg));

  let scale = options.scale ?? (window.devicePixelRatio || 1);
  // Scale down screenshots that would be bigger than the browser allows.
  scale = Math.min(scale, MAX_SIDE / width, MAX_SIDE / height, Math.sqrt(MAX_AREA / (width * height)));
  const canvas = options.canvas ?? document.createElement('canvas');
  canvas.width = Math.max(1, Math.floor(width * scale));
  canvas.height = Math.max(1, Math.floor(height * scale));
  canvas.style.width = `${width}px`;
  canvas.style.height = `${height}px`;
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  const draw = () => {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    if (options.backgroundColor) {
      ctx.fillStyle = options.backgroundColor;
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    }
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  };
  draw();
  // Safari paints images and fonts inside an SVG image only after the first draw: draw again once it has.
  if (isSafari()) {
    await nextFrame();
    await nextFrame();
    draw();
  }
  return canvas;
}

/** The screenshot as a data URL of the given type (PNG by default). */
export async function toDataUrl(element: Element, options: Options = {}): Promise<string> {
  const canvas = await toCanvas(element, options);
  return canvas.toDataURL(options.type ?? 'image/png', options.quality ?? 0.92);
}

/** The screenshot as a PNG data URL. */
export function toPng(element: Element, options: Options = {}): Promise<string> {
  return toDataUrl(element, { ...options, type: 'image/png' });
}

/** The screenshot as a JPEG data URL. White background unless `backgroundColor` says otherwise. */
export function toJpeg(element: Element, options: Options = {}): Promise<string> {
  return toDataUrl(element, { backgroundColor: '#ffffff', ...options, type: 'image/jpeg' });
}

/** The screenshot as a WebP data URL (PNG in browsers without WebP support). */
export function toWebp(element: Element, options: Options = {}): Promise<string> {
  return toDataUrl(element, { ...options, type: 'image/webp' });
}

/** The screenshot as a Blob (PNG by default), for uploading or saving. */
export async function toBlob(element: Element, options: Options = {}): Promise<Blob> {
  const type = options.type ?? 'image/png';
  const canvas = await toCanvas(element, type === 'image/jpeg' ? { backgroundColor: '#ffffff', ...options } : options);
  return new Promise((resolve, reject) =>
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error('html2shot: the image could not be encoded'))),
      type,
      options.quality ?? 0.92,
    ),
  );
}

/**
 * html2canvas-compatible: `html2shot(element, options)` resolves to a canvas with a white background.
 * Switching from html2canvas is a one-line change.
 */
export default function html2shot(element: Element, options: Options = {}): Promise<HTMLCanvasElement> {
  return toCanvas(element, { backgroundColor: '#ffffff', ...options });
}
