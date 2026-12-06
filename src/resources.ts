/**
 * Everything a screenshot needs from the network, embedded as data URLs: images, CSS backgrounds and fonts.
 * An SVG image can't load anything itself, so whatever isn't embedded would be missing from the picture.
 */

export interface FetchOptions {
  /** Milliseconds to wait for each image or font. */
  timeout: number;
  /** A URL prefix for images that don't allow cross-origin requests, e.g. "https://my.site/proxy?url=". */
  proxy?: string;
  /** Used for images that can't be loaded. */
  placeholder: string;
  /** Called with the URL of each resource that couldn't be loaded. */
  onError?: (url: string, error: unknown) => void;
}

/** A transparent 1×1 GIF. */
export const TRANSPARENT = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';

const cache = new Map<string, Promise<string>>();

/** Forgets embedded resources, so the next screenshot fetches them again. */
export function clearCache(): void {
  cache.clear();
}

async function readAsDataUrl(blob: Blob): Promise<string> {
  if (typeof FileReader === 'undefined') {
    // Outside the browser (tests, workers without FileReader).
    const bytes = new Uint8Array(await blob.arrayBuffer());
    let binary = '';
    for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    return `data:${blob.type || 'application/octet-stream'};base64,${btoa(binary)}`;
  }
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

async function get(url: string, timeout: number): Promise<Blob> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeout);
  try {
    const response = await fetch(url, { mode: 'cors', credentials: 'same-origin', signal: controller.signal });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return await response.blob();
  } finally {
    clearTimeout(timer);
  }
}

/** Fetches a URL as a data URL, once per URL. Never rejects: failures give `fallback` (or the placeholder). */
export function embed(url: string, options: FetchOptions, fallback = options.placeholder): Promise<string> {
  if (url.startsWith('data:')) return Promise.resolve(url);
  let result = cache.get(url);
  if (!result) {
    result = (async () => {
      try {
        return await readAsDataUrl(await get(url, options.timeout));
      } catch (error) {
        if (options.proxy && !url.startsWith('blob:')) {
          try {
            return await readAsDataUrl(await get(options.proxy + encodeURIComponent(url), options.timeout));
          } catch {
            // fall through to the error below
          }
        }
        cache.delete(url); // try again next time, it may have been a network blip
        throw error;
      }
    })();
    cache.set(url, result);
  }
  return result.catch((error) => {
    options.onError?.(url, error);
    return fallback;
  });
}

const URL_PATTERN = /url\((['"]?)([^'")]+)\1\)/g;

/** The URLs in a CSS value or rule, as written. */
export function cssUrls(css: string): string[] {
  return [...css.matchAll(URL_PATTERN)].map((m) => m[2]!);
}

/**
 * Replaces every `url(...)` in CSS text with an embedded data URL. Relative URLs are resolved against `base`.
 * References to elements in the same document (`url(#gradient)`) are kept as fragment references.
 */
export async function embedCss(css: string, base: string, options: FetchOptions): Promise<string> {
  const urls = cssUrls(css);
  if (!urls.length) return css;
  const page = base.split('#')[0];
  const replacements = new Map<string, string>();
  await Promise.all(
    urls.map(async (raw) => {
      if (replacements.has(raw)) return;
      if (raw.startsWith('#') || raw.startsWith('data:')) return replacements.set(raw, raw);
      const absolute = new URL(raw, base);
      if (absolute.hash && absolute.href.split('#')[0] === page) return replacements.set(raw, absolute.hash);
      replacements.set(raw, await embed(absolute.href, options));
    }),
  );
  return css.replace(URL_PATTERN, (_, _q, raw: string) => `url("${replacements.get(raw)}")`);
}

/** Parses a `unicode-range` descriptor into [start, end] pairs. */
export function parseUnicodeRange(range: string): [number, number][] {
  return range
    .split(',')
    .map((part) => part.trim().replace(/^u\+/i, ''))
    .filter(Boolean)
    .map((part) => {
      if (part.includes('?')) {
        return [parseInt(part.replace(/\?/g, '0'), 16), parseInt(part.replace(/\?/g, 'f'), 16)];
      }
      const [start, end = start] = part.split('-');
      return [parseInt(start!, 16), parseInt(end!, 16)];
    });
}

/** Whether any character in `text` falls inside the unicode range (an empty range means all characters). */
export function coversText(range: string, codePoints: Set<number>): boolean {
  if (!range.trim()) return true;
  const ranges = parseUnicodeRange(range);
  for (const code of codePoints) {
    for (const [start, end] of ranges) if (code >= start && code <= end) return true;
  }
  return false;
}

/** Splits a `font-family` list into lowercase family names without quotes. */
export function familyNames(value: string): string[] {
  return value
    .split(',')
    .map((name) =>
      name
        .trim()
        .replace(/^['"]|['"]$/g, '')
        .toLowerCase(),
    )
    .filter(Boolean);
}

/** Picks the best source from a `src` descriptor: the first woff2, else the first url. */
export function pickFontSource(src: string): { url: string; format?: string } | undefined {
  const sources = [...src.matchAll(/url\((['"]?)([^'")]+)\1\)\s*(?:format\((['"]?)([^'")]+)\3\))?/g)].map((m) => ({
    url: m[2]!,
    format: m[4],
  }));
  return sources.find((s) => s.format === 'woff2' || /\.woff2(?:[?#]|$)/i.test(s.url)) ?? sources[0];
}

interface FaceRule {
  rule: CSSFontFaceRule;
  base: string;
}

/** Every @font-face rule the document can see, with the URL their sources are relative to. */
async function fontFaces(doc: Document, options: FetchOptions): Promise<FaceRule[]> {
  const faces: FaceRule[] = [];
  const visit = async (rules: CSSRuleList, base: string, depth: number): Promise<void> => {
    for (const rule of Array.from(rules)) {
      if (rule.constructor.name === 'CSSFontFaceRule' || rule.type === 5) {
        faces.push({ rule: rule as CSSFontFaceRule, base });
      } else if (rule.type === 3) {
        const sheet = (rule as CSSImportRule).styleSheet;
        if (sheet && depth < 5) await visitSheet(sheet, depth + 1);
      } else if ('cssRules' in rule && (rule as CSSGroupingRule).cssRules) {
        await visit((rule as CSSGroupingRule).cssRules, base, depth);
      }
    }
  };
  const visitSheet = async (sheet: CSSStyleSheet, depth: number): Promise<void> => {
    const base = sheet.href ?? doc.baseURI;
    let rules: CSSRuleList | undefined;
    try {
      rules = sheet.cssRules;
    } catch {
      // A cross-origin stylesheet (Google Fonts, a CDN): fetch its text and read the @font-face rules from it.
      if (!sheet.href) return;
      try {
        const text = await (await fetch(sheet.href, { mode: 'cors' })).text();
        const parsed = new CSSStyleSheet();
        parsed.replaceSync(text.replace(/@import[^;]+;/g, ''));
        rules = parsed.cssRules;
      } catch (error) {
        options.onError?.(sheet.href, error);
        return;
      }
    }
    await visit(rules, base, depth);
  };
  const sheets = [...Array.from(doc.styleSheets), ...(doc.adoptedStyleSheets ?? [])];
  for (const sheet of sheets) await visitSheet(sheet as CSSStyleSheet, 0);
  return faces;
}

/**
 * @font-face rules for the fonts a screenshot uses, with the font files embedded. Only faces whose family is used
 * and whose `unicode-range` covers characters in the screenshot are included, so a page using Google Fonts embeds
 * one or two small files instead of every language subset.
 */
export async function fontCss(
  docs: Iterable<Document>,
  families: Set<string>,
  codePoints: Set<number>,
  options: FetchOptions,
): Promise<string> {
  const rules: Promise<string>[] = [];
  for (const doc of docs) {
    for (const { rule, base } of await fontFaces(doc, options)) {
      const style = rule.style;
      const family = familyNames(style.getPropertyValue('font-family'))[0];
      if (!family || !families.has(family)) continue;
      if (!coversText(style.getPropertyValue('unicode-range'), codePoints)) continue;
      const source = pickFontSource(style.getPropertyValue('src'));
      if (!source) continue;
      rules.push(
        embed(new URL(source.url, base).href, options, '').then((data) => {
          if (!data) return '';
          const descriptors = ['font-family', 'font-style', 'font-weight', 'font-stretch', 'unicode-range']
            .map((name) => [name, style.getPropertyValue(name)] as const)
            .filter(([, value]) => value)
            .map(([name, value]) => `${name}:${value};`)
            .join('');
          const format = source.format ? ` format("${source.format}")` : '';
          return `@font-face{${descriptors}src:url("${data}")${format};font-display:block;}`;
        }),
      );
    }
  }
  return (await Promise.all(rules)).join('');
}
