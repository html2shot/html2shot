/**
 * Computed styles, written as compactly as possible.
 *
 * Every cloned element gets the styles it actually has on the page, so the screenshot matches without the page's
 * stylesheets. To keep the output small (and fast to render), a property is only written when the clone would not
 * get the same value anyway: inherited properties that match the parent, and other properties that match the
 * browser's default for that tag, are left out.
 */

/** Properties that inherit by default (CSS specs), plus SVG presentation properties that inherit. */
const INHERITED = new Set(
  (
    'border-collapse border-spacing caption-side color color-scheme cursor direction empty-cells font font-family ' +
    'font-feature-settings font-kerning font-language-override font-optical-sizing font-palette font-size ' +
    'font-size-adjust font-stretch font-style font-synthesis font-synthesis-small-caps font-synthesis-style ' +
    'font-synthesis-weight font-variant font-variant-alternates font-variant-caps font-variant-east-asian ' +
    'font-variant-emoji font-variant-ligatures font-variant-numeric font-variant-position font-variation-settings ' +
    'font-weight hyphenate-character hyphens image-orientation image-rendering letter-spacing line-break ' +
    'line-height list-style list-style-image list-style-position list-style-type orphans overflow-wrap ' +
    'paint-order pointer-events print-color-adjust quotes ruby-position tab-size text-align text-align-last ' +
    'text-anchor text-decoration-skip-ink text-emphasis text-emphasis-color text-emphasis-position ' +
    'text-emphasis-style text-indent text-justify text-orientation text-rendering text-shadow text-size-adjust ' +
    'text-transform text-underline-offset text-underline-position text-wrap text-wrap-mode text-wrap-style ' +
    'visibility white-space white-space-collapse widows word-break word-spacing word-wrap writing-mode ' +
    'accent-color caret-color clip-rule color-interpolation color-interpolation-filters color-rendering fill ' +
    'fill-opacity fill-rule marker marker-end marker-mid marker-start shape-rendering stroke stroke-dasharray ' +
    'stroke-dashoffset stroke-linecap stroke-linejoin stroke-miterlimit stroke-opacity stroke-width dominant-baseline ' +
    'glyph-orientation-vertical -webkit-font-smoothing -moz-osx-font-smoothing -webkit-text-fill-color ' +
    '-webkit-text-stroke -webkit-text-stroke-color -webkit-text-stroke-width -webkit-text-security ' +
    '-webkit-border-horizontal-spacing -webkit-border-vertical-spacing -webkit-locale -webkit-rtl-ordering ' +
    '-webkit-text-combine -webkit-text-orientation -webkit-writing-mode -webkit-hyphenate-character ' +
    '-webkit-line-break -webkit-user-modify -webkit-tap-highlight-color -webkit-print-color-adjust ' +
    '-webkit-text-decorations-in-effect -webkit-text-size-adjust -webkit-text-emphasis ' +
    '-webkit-text-emphasis-color -webkit-text-emphasis-position -webkit-text-emphasis-style -webkit-ruby-position ' +
    'math-depth math-shift math-style forced-color-adjust'
  ).split(' '),
);

/**
 * Sizes that depend on each element's content. They are left out of shared styles and written per element
 * (see `geometry`). The logical sizes are never written: width and height say the same thing.
 */
export const GEOMETRY = new Set([
  'width',
  'height',
  'inline-size',
  'block-size',
  'transform-origin',
  'perspective-origin',
]);

/**
 * Properties whose default is `currentcolor` (follow the text colour). Browsers report them as fixed colours, and
 * writing that fixed colour would stop them following colour changes further down (pseudo-elements like
 * ::first-letter can't override some of them). So they are left out whenever they equal the element's colour.
 */
const CURRENT_COLOR = new Set(
  (
    'border-top-color border-right-color border-bottom-color border-left-color border-block-start-color ' +
    'border-block-end-color border-inline-start-color border-inline-end-color outline-color column-rule-color ' +
    'row-rule-color text-decoration-color text-emphasis-color -webkit-text-fill-color -webkit-text-stroke-color ' +
    '-webkit-text-emphasis-color'
  ).split(' '),
);

/** Never written: they only matter for interaction or motion, which a still image doesn't have. */
const SKIPPED =
  /^(?:-webkit-border-image$|transition|animation|will-change|cursor|pointer-events|user-select|-webkit-user-select|caret|scroll-|overscroll|touch-action|-webkit-tap|view-transition|interpolate-size)/;

export const XHTML = 'http://www.w3.org/1999/xhtml';
export const SVG = 'http://www.w3.org/2000/svg';

export type Styles = Map<string, string>;

let frame: HTMLIFrameElement | undefined;
const defaults = new Map<string, Styles>();

/** A blank page to read the browser's default styles from. Kept until `releaseSandbox()`. */
function sandbox(): Document {
  if (!frame?.contentDocument) {
    frame = document.createElement('iframe');
    frame.setAttribute('aria-hidden', 'true');
    frame.tabIndex = -1;
    frame.style.cssText =
      'position:fixed;left:-10000px;top:0;width:1000px;height:1000px;border:0;visibility:hidden;pointer-events:none';
    document.documentElement.appendChild(frame);
    const doc = frame.contentDocument!;
    doc.open();
    doc.write('<!doctype html><html><head><meta charset="utf-8"></head><body></body></html>');
    doc.close();
  }
  return frame.contentDocument!;
}

/** Removes the hidden page used for default styles. The defaults themselves stay cached. */
export function releaseSandbox(): void {
  frame?.remove();
  frame = undefined;
}

/** Reads every property of a computed style into a map. */
export function snapshot(style: CSSStyleDeclaration): Styles {
  const map: Styles = new Map();
  for (let i = 0; i < style.length; i++) {
    const name = style[i]!;
    map.set(name, style.getPropertyValue(name));
  }
  return map;
}

/** The browser's default computed style for an element with this tag (and namespace). */
export function defaultStyle(tag: string, ns: string | null): Styles {
  const key = `${ns === SVG ? 'svg:' : ''}${tag}`;
  let styles = defaults.get(key);
  if (!styles) {
    const doc = sandbox();
    const win = doc.defaultView!;
    let el: Element;
    let holder: Element = doc.body;
    if (ns === SVG && tag !== 'svg') {
      holder = doc.createElementNS(SVG, 'svg');
      doc.body.appendChild(holder);
    }
    try {
      el = ns === SVG ? doc.createElementNS(SVG, tag) : doc.createElement(tag);
    } catch {
      el = doc.createElement('span');
    }
    holder.appendChild(el);
    styles = snapshot(win.getComputedStyle(el));
    if (holder === doc.body) el.remove();
    else holder.remove();
    defaults.set(key, styles);
  }
  return styles;
}

/** Unusual values for inherited properties, to see which ones a tag resets (a textarea resets `line-height`). */
const PROBE =
  'color:rgb(1,2,3);font-family:html2shot-probe;font-size:13px;font-weight:300;font-style:italic;' +
  'font-variant:small-caps;font-stretch:condensed;line-height:37px;letter-spacing:3px;word-spacing:5px;' +
  'text-align:right;text-indent:7px;text-transform:lowercase;white-space:pre;text-shadow:rgb(1,2,3) 1px 1px 0px;' +
  'list-style-type:square;text-decoration-color:rgb(1,2,3);-webkit-text-fill-color:rgb(1,2,3)';
const probes = new Map<string, Styles>();

/** A tag's computed style inside a parent with the unusual values above (key '' gives the parent's own style). */
function probed(tag: string, ns: string | null): Styles {
  const key = `${ns === SVG ? 'svg:' : ''}${tag}`;
  let styles = probes.get(key);
  if (!styles) {
    const doc = sandbox();
    const parent = doc.createElement('div');
    parent.setAttribute('style', PROBE);
    doc.body.appendChild(parent);
    let el: Element = parent;
    if (tag) {
      let holder: Element = parent;
      if (ns === SVG && tag !== 'svg') holder = parent.appendChild(doc.createElementNS(SVG, 'svg'));
      try {
        el = holder.appendChild(ns === SVG ? doc.createElementNS(SVG, tag) : doc.createElement(tag));
      } catch {
        el = holder.appendChild(doc.createElement('span'));
      }
    }
    styles = snapshot(doc.defaultView!.getComputedStyle(el));
    parent.remove();
    probes.set(key, styles);
  }
  return styles;
}

/** Whether the browser's own stylesheet sets this inherited property for the tag (like `font-weight` on `<b>`). */
function setByBrowser(tag: string, ns: string | null, name: string): boolean {
  return (
    defaultStyle(tag, ns).get(name) !== defaultStyle('div', null).get(name) ||
    probed(tag, ns).get(name) !== probed('', null).get(name)
  );
}

/**
 * The CSS declarations an element needs: its computed style minus what the clone gets anyway.
 * `parent` is the parent's computed style, or undefined for the root (then every inherited property is written).
 */
export function declarations(
  style: Styles,
  tag: string,
  ns: string | null,
  parent: Styles | undefined,
  base: Styles = defaultStyle(tag, ns),
): string {
  let css = '';
  for (const [name, value] of style) {
    if (name.startsWith('--') || SKIPPED.test(name) || GEOMETRY.has(name) || value === '') continue;
    if (CURRENT_COLOR.has(name) && value === style.get('color')) continue;
    if (INHERITED.has(name)) {
      // Safe to leave out only when the clone inherits the same value and the browser doesn't override it.
      if (parent && parent.get(name) === value && !setByBrowser(tag, ns, name)) continue;
    } else if (base.get(name) === value) continue;
    css += `${name}:${value};`;
  }
  return css;
}

/** An element's own width and height (and transform origins when they matter), read fresh from the page. */
export function geometry(computed: CSSStyleDeclaration, tag: string, ns: string | null): string {
  const base = defaultStyle(tag, ns);
  let css = '';
  for (const name of ['width', 'height']) {
    const value = computed.getPropertyValue(name);
    if (value && value !== base.get(name)) css += `${name}:${value};`;
  }
  const transformed =
    computed.getPropertyValue('transform') !== 'none' ||
    computed.getPropertyValue('rotate') !== 'none' ||
    computed.getPropertyValue('scale') !== 'none' ||
    computed.getPropertyValue('translate') !== 'none';
  if (transformed) css += `transform-origin:${computed.getPropertyValue('transform-origin')};`;
  if (computed.getPropertyValue('perspective') !== 'none') {
    css += `perspective-origin:${computed.getPropertyValue('perspective-origin')};`;
  }
  return css;
}

const baselines = new Map<string, number>();

/**
 * How far below the text baseline a native checkbox or radio button of this size sits, compared with an empty box
 * with `appearance: none` (used when Firefox's controls are redrawn with CSS, so the text beside them stays put).
 */
export function nativeBaselineShift(type: string, width: string, height: string, marginBottom: string): number {
  const key = `${type}|${width}|${height}|${marginBottom}`;
  let shift = baselines.get(key);
  if (shift === undefined) {
    const doc = sandbox();
    const line = doc.createElement('div');
    line.style.cssText = 'font:16px/20px serif;white-space:nowrap';
    const text = line.appendChild(doc.createElement('span'));
    text.textContent = 'x';
    const input = line.appendChild(doc.createElement('input'));
    input.type = type;
    input.style.cssText = `width:${width};height:${height};margin:0 0 ${marginBottom};box-sizing:border-box`;
    doc.body.appendChild(line);
    const offset = () => input.getBoundingClientRect().top - text.getBoundingClientRect().top;
    const native = offset();
    input.style.appearance = 'none';
    shift = native - offset();
    line.remove();
    baselines.set(key, shift);
  }
  return shift;
}
