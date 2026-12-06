/**
 * Builds a self-contained copy of an element: same structure, every style inlined (as compact classes), form values
 * and scroll positions kept, Shadow DOM flattened, and canvases, videos and iframes turned into images.
 */
import { embed, familyNames, type FetchOptions } from './resources.js';
import { declarations, geometry, nativeBaselineShift, snapshot, SVG, XHTML, type Styles } from './styles.js';

export interface CloneOptions extends FetchOptions {
  /** Return false to leave an element (and its children) out. */
  filter?: (el: Element) => boolean;
  /** Renders a same-origin iframe's page to a data URL. */
  captureFrame?: (doc: Document, width: number, height: number) => Promise<string>;
}

export interface CloneResult {
  /** The copy, in a separate inert document (nothing loads or runs in it). */
  clone: Element;
  /** The copy's document, for `onclone`. */
  doc: Document;
  /** CSS for the copy: one class per distinct style, plus pseudo-element rules. */
  css: string;
  /** Font families used, lowercase. */
  families: Set<string>;
  /** Every character shown, to pick only the font files needed. */
  codePoints: Set<number>;
  /** Documents the content comes from (the page, and same-origin iframes), to look up @font-face rules. */
  docs: Set<Document>;
  /** SVG definitions referenced from inside the copy but defined outside it (icon sprites, gradients). */
  defs: Element[];
}

/** Whether native form controls must be drawn with CSS: Firefox leaves them out of SVG images. */
const DRAW_WIDGETS = typeof CSS !== 'undefined' && CSS.supports('-moz-appearance', 'none');

/** Elements that never show anything. */
const SKIP = new Set(['script', 'noscript', 'template', 'style', 'link', 'meta', 'title', 'head', 'base', 'source']);

// A text that would break the XML of the SVG image.
// eslint-disable-next-line no-control-regex
const INVALID_XML = /[\u0000-\u0008\u000B\u000C\u000E-\u001F￾￿]/g;

const REF = /url\(\s*['"]?#([^'")\s]+)/g;

/**
 * The properties most likely to differ between elements that otherwise look alike (for example odd and even rows
 * styled with :nth-child). Two elements share a style snapshot only if all of these match.
 */
const FINGERPRINT = (
  'display position top right bottom left float clear z-index min-width min-height max-width ' +
  'max-height margin-top margin-right margin-bottom margin-left padding-top padding-right padding-bottom ' +
  'padding-left border-top-width border-right-width border-bottom-width border-left-width border-top-style ' +
  'border-right-style border-bottom-style border-left-style border-top-color border-right-color ' +
  'border-bottom-color border-left-color border-top-left-radius border-top-right-radius ' +
  'border-bottom-right-radius border-bottom-left-radius background-color background-image color opacity ' +
  'visibility transform box-shadow filter font-family font-size font-weight font-style line-height text-align ' +
  'text-decoration-line text-decoration-color text-transform text-shadow letter-spacing white-space overflow-x ' +
  'overflow-y flex-direction flex-grow justify-content align-items gap grid-template-columns order outline-style ' +
  'clip-path list-style-type vertical-align content fill stroke'
).split(' ');

const MARKER_PROPS = ['color', 'font-weight', 'font-size', 'font-family', 'font-style'];
const LETTER_PROPS = [...MARKER_PROPS, 'float', 'line-height', 'text-transform', 'background-color', 'margin-left'];

/** Whether a pseudo-element's style differs from its element's in any of these properties. */
function differs(pseudo: CSSStyleDeclaration, element: Styles, props: string[]): boolean {
  return props.some((name) => pseudo.getPropertyValue(name) !== element.get(name));
}

/** Whether an element's first content is text (so ::first-letter and ::first-line can apply). */
function startsWithText(el: Element): boolean {
  for (const node of Array.from(el.childNodes)) {
    if (node.nodeType === 3 && (node as Text).data.trim()) return true;
    if (node.nodeType === 1) return false;
  }
  return false;
}

class Cloner {
  readonly doc = document.implementation.createHTMLDocument('');
  readonly families = new Set<string>();
  readonly codePoints = new Set<number>();
  readonly docs = new Set<Document>();
  readonly tasks: Promise<unknown>[] = [];
  private readonly classes = new Map<string, string>();
  private readonly rules: string[] = [];
  private readonly ids = new Set<string>();
  private readonly refs = new Set<string>();

  private readonly styleCache = new Map<string, Styles>();
  private readonly declarationCache = new Map<string, string>();
  private readonly styleIds = new WeakMap<Styles, number>();

  constructor(private readonly options: CloneOptions) {}

  private nextId = 1;

  /** A number for each distinct style snapshot, used in cache keys. */
  private idOf(styles: Styles | undefined): number {
    if (!styles) return 0;
    let id = this.styleIds.get(styles);
    if (id === undefined) {
      id = this.nextId++;
      this.styleIds.set(styles, id);
    }
    return id;
  }

  /**
   * An element's computed style. Reading all ~480 properties is the slowest part of a screenshot, so elements
   * that look alike (same tag, attributes and parent style, and the same values for the most visual properties)
   * share one snapshot. Repeated rows, cards and list items are read once.
   */
  private stylesOf(el: Element, computed: CSSStyleDeclaration, parent: Styles | undefined): Styles {
    let key = `${this.idOf(parent)}|${el.namespaceURI}|${el.localName}`;
    for (const attr of Array.from(el.attributes)) key += `|${attr.name}=${attr.value}`;
    for (const name of FINGERPRINT) key += `|${computed.getPropertyValue(name)}`;
    let styles = this.styleCache.get(key);
    if (!styles) {
      styles = snapshot(computed);
      this.styleCache.set(key, styles);
    }
    return styles;
  }

  private declarationsOf(styles: Styles, tag: string, ns: string | null, parent: Styles | undefined): string {
    const key = `${this.idOf(styles)}|${this.idOf(parent)}|${ns}|${tag}`;
    let css = this.declarationCache.get(key);
    if (css === undefined) {
      css = declarations(styles, tag, ns, parent);
      this.declarationCache.set(key, css);
    }
    return css;
  }

  get css(): string {
    return this.rules.join('');
  }

  /** A class for a style, shared by every element with the same style. `pseudo` lists pseudo-element rules. */
  private classFor(css: string, prefix: string, pseudo?: [string, string][]): string {
    const key = pseudo ? pseudo.map(([which, rule]) => which + rule).join('|') : css;
    let name = this.classes.get(prefix + key);
    if (!name) {
      name = `${prefix}${this.classes.size.toString(36)}`;
      this.classes.set(prefix + key, name);
      if (pseudo) for (const [which, rule] of pseudo) this.rules.push(`.${name}${which}{${rule}}`);
      else this.rules.push(`.${name}{${css}}`);
    }
    return name;
  }

  private addText(text: string): void {
    for (const char of text) this.codePoints.add(char.codePointAt(0)!);
  }

  private embedAttribute(clone: Element, name: string, url: string, ns: string | null = null): void {
    if (!url) return;
    this.tasks.push(
      embed(url, this.options).then((data) => {
        if (ns) clone.setAttributeNS(ns, name, data);
        else clone.setAttribute(name, data);
      }),
    );
  }

  /** CSS for ::before, ::after and ::placeholder, relative to the element's own style. */
  private pseudoStyles(el: Element, win: Window, styles: Styles): [string, string][] | undefined {
    const result: [string, string][] = [];
    for (const which of ['::before', '::after']) {
      const style = win.getComputedStyle(el, which);
      const content = style.getPropertyValue('content');
      if (!content || content === 'none' || content === 'normal') continue;
      for (const [, text] of content.matchAll(/"((?:[^"\\]|\\.)*)"/g)) this.addText(text!);
      this.families.add(familyNames(style.getPropertyValue('font-family'))[0] ?? '');
      result.push([
        which,
        declarations(snapshot(style), 'span', XHTML, styles) + geometry(style, 'span', XHTML) + `content:${content};`,
      ]);
    }
    const display = styles.get('display') ?? '';
    // List markers with their own content or colour (li::marker { content: ... }).
    if (display.includes('list-item')) {
      const marker = win.getComputedStyle(el, '::marker');
      const content = marker.getPropertyValue('content');
      if ((content && content !== 'normal') || differs(marker, styles, MARKER_PROPS)) {
        for (const [, text] of content.matchAll(/"((?:[^"\\]|\\.)*)"/g)) this.addText(text!);
        result.push(['::marker', declarations(snapshot(marker), 'span', XHTML, styles) + `content:${content};`]);
      }
    }
    // Drop caps and styled first lines, on blocks that start with text.
    if (/block|list-item|table-cell|flow-root|flex|grid/.test(display) && startsWithText(el)) {
      for (const which of ['::first-letter', '::first-line']) {
        const style = win.getComputedStyle(el, which);
        if (differs(style, styles, LETTER_PROPS)) {
          result.push([which, declarations(snapshot(style), 'span', XHTML, styles)]);
        }
      }
    }
    const field = el as HTMLInputElement;
    if ((el.localName === 'input' || el.localName === 'textarea') && field.placeholder && !field.value) {
      result.push([
        '::placeholder',
        declarations(snapshot(win.getComputedStyle(el, '::placeholder')), 'span', XHTML, styles),
      ]);
      this.addText(field.placeholder);
    }
    return result.length ? result : undefined;
  }

  /** A replacement <img> for elements that are drawn by script or the browser (canvas, video, iframe). */
  private replacement(el: Element): Element | undefined {
    const tag = el.localName;
    if (el.namespaceURI !== XHTML || !['canvas', 'video', 'iframe'].includes(tag)) return undefined;
    const img = this.doc.createElement('img');
    if (el.id) img.id = el.id;
    if (tag === 'canvas') {
      try {
        img.src = (el as HTMLCanvasElement).toDataURL();
      } catch {
        img.src = this.options.placeholder; // a canvas tainted by cross-origin images can't be read
      }
    } else if (tag === 'video') {
      const video = el as HTMLVideoElement;
      try {
        const canvas = document.createElement('canvas');
        canvas.width = video.videoWidth;
        canvas.height = video.videoHeight;
        if (!canvas.width) throw new Error('no frame');
        canvas.getContext('2d')!.drawImage(video, 0, 0);
        img.src = canvas.toDataURL();
      } catch {
        img.src = this.options.placeholder;
        if (video.poster) this.embedAttribute(img, 'src', video.poster);
      }
    } else {
      const frame = el as HTMLIFrameElement;
      img.src = this.options.placeholder;
      let doc: Document | null = null;
      try {
        doc = frame.contentDocument;
      } catch {
        // cross-origin: can't be read
      }
      if (doc?.documentElement && this.options.captureFrame) {
        this.docs.add(doc);
        this.tasks.push(
          this.options
            .captureFrame(doc, frame.clientWidth, frame.clientHeight)
            .then((data) => img.setAttribute('src', data))
            .catch((error) => this.options.onError?.(frame.src, error)),
        );
      }
    }
    return img;
  }

  /**
   * Firefox doesn't paint native form controls inside an SVG image: checkboxes, radio buttons and range sliders
   * would vanish, and selects lose their arrow. There they are drawn with plain CSS instead.
   */
  private widgetCss(el: Element, styles: Styles, computed: CSSStyleDeclaration): string {
    if (!DRAW_WIDGETS || (styles.get('appearance') ?? 'auto') === 'none') return '';
    const accentColor = styles.get('accent-color');
    const accent = !accentColor || accentColor === 'auto' ? '#0060df' : accentColor;
    if (el.localName === 'select') {
      const arrow = `<svg xmlns="http://www.w3.org/2000/svg" width="8" height="5"><path d="M0 0l4 5 4-5z" fill="${styles.get('color')}"/></svg>`;
      const layers = styles.get('background-image');
      const image = `url("data:image/svg+xml,${encodeURIComponent(arrow)}")`;
      return (
        `appearance:none;background-image:${image}${layers && layers !== 'none' ? `,${layers}` : ''};` +
        'background-repeat:no-repeat;background-position:right 8px center;'
      );
    }
    if (el.localName !== 'input') return '';
    const input = el as HTMLInputElement;
    let box = 'appearance:none;box-sizing:border-box;';
    if (input.type === 'checkbox' || input.type === 'radio') {
      if ((styles.get('vertical-align') ?? 'baseline') === 'baseline') {
        const shift = nativeBaselineShift(
          input.type,
          computed.getPropertyValue('width'),
          computed.getPropertyValue('height'),
          computed.getPropertyValue('margin-bottom'),
        );
        if (Math.abs(shift) >= 0.25) box += `vertical-align:${(-shift).toFixed(2)}px;`;
      }
      const shape = input.type === 'radio' ? 'border-radius:50%;' : 'border-radius:3px;';
      if (!input.checked) return `${box}${shape}border:1px solid #8f8f9d;background:#fff;`;
      if (input.type === 'radio') {
        return `${box}${shape}border:1px solid ${accent};background:radial-gradient(circle,${accent} 0 35%,#fff 40%);`;
      }
      const tick = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16"><path d="M3.5 8.5l3 3 6-7" stroke="#fff" stroke-width="2.2" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
      return `${box}${shape}border:1px solid ${accent};background:${accent} url("data:image/svg+xml,${encodeURIComponent(tick)}") center/100% no-repeat;`;
    }
    if (input.type === 'range') {
      const min = Number(input.min || 0);
      const max = Number(input.max || 100);
      const fraction = max > min ? (Number(input.value) - min) / (max - min) : 0;
      const at = `calc(8px + (100% - 16px) * ${fraction.toFixed(4)})`;
      return (
        `${box}border:0;background:` +
        `radial-gradient(circle at ${at} 50%,#5b5b66 0 6.5px,#fff 7px 8.5px,transparent 9px),` +
        `linear-gradient(${accent},${accent}) 0 50%/${at} 6px no-repeat,` +
        'linear-gradient(#e9e9ed,#e9e9ed) 0 50%/100% 6px no-repeat;border-radius:3px;'
      );
    }
    return '';
  }

  /** Copies form state that lives in properties rather than attributes. */
  private formState(el: Element, clone: Element): void {
    const tag = el.localName;
    if (tag === 'input') {
      const input = el as HTMLInputElement;
      if (input.type === 'checkbox' || input.type === 'radio') {
        if (input.checked) clone.setAttribute('checked', '');
        else clone.removeAttribute('checked');
      } else if (input.type !== 'file' && input.type !== 'password') {
        clone.setAttribute('value', input.value);
        this.addText(input.value);
      } else if (input.type === 'password') {
        clone.setAttribute('value', input.value);
      }
    } else if (tag === 'textarea') {
      clone.textContent = (el as HTMLTextAreaElement).value;
      this.addText((el as HTMLTextAreaElement).value);
    } else if (tag === 'option') {
      if ((el as HTMLOptionElement).selected) clone.setAttribute('selected', '');
      else clone.removeAttribute('selected');
    } else if (tag === 'details' && (el as HTMLDetailsElement).open) {
      clone.setAttribute('open', '');
    }
  }

  /**
   * Scroll containers are drawn without scrollbars. The space a scrollbar took is added as padding, so the content
   * keeps exactly the width it has on the page.
   */
  private overflowCss(el: Element, styles: Styles, computed: CSSStyleDeclaration): string {
    const scrolls = (v: string | undefined) => v === 'auto' || v === 'scroll' || v === 'overlay';
    if (!scrolls(styles.get('overflow-x')) && !scrolls(styles.get('overflow-y'))) return '';
    const box = el as HTMLElement;
    const px = (name: string) => parseFloat(computed.getPropertyValue(name)) || 0;
    const vertical = box.offsetWidth - box.clientWidth - px('border-left-width') - px('border-right-width');
    const horizontal = box.offsetHeight - box.clientHeight - px('border-top-width') - px('border-bottom-width');
    let css = 'overflow:hidden;';
    const contentBox = styles.get('box-sizing') !== 'border-box';
    if (vertical > 0) {
      css += `padding-right:${px('padding-right') + vertical}px;`;
      if (contentBox) css += `width:${px('width') - vertical}px;`;
    }
    if (horizontal > 0) {
      css += `padding-bottom:${px('padding-bottom') + horizontal}px;`;
      if (contentBox) css += `height:${px('height') - horizontal}px;`;
    }
    return css;
  }

  /** Content scrolled inside an element is shifted, since a still image can't scroll. */
  private scroll(el: Element, clone: Element, styles: Styles): void {
    const { scrollTop: top, scrollLeft: left } = el;
    if (!top && !left) return;
    const shift = `translate:${-left}px ${-top}px`;
    const display = styles.get('display') ?? '';
    if (/flex|grid/.test(display)) {
      for (const child of Array.from(clone.children)) {
        child.setAttribute('style', `${child.getAttribute('style') ?? ''};${shift}`);
      }
      return;
    }
    const wrapper = this.doc.createElement('div');
    wrapper.setAttribute('style', shift);
    wrapper.append(...Array.from(clone.childNodes));
    clone.appendChild(wrapper);
  }

  /** The nodes an element shows: its shadow root's, or a slot's assigned nodes. */
  private children(el: Element): ArrayLike<Node> {
    if (el.shadowRoot) return el.shadowRoot.childNodes;
    if (el.localName === 'slot') {
      const assigned = (el as HTMLSlotElement).assignedNodes({ flatten: true });
      if (assigned.length) return assigned;
    }
    return el.childNodes;
  }

  /**
   * Copies a node and everything inside it. `parent` is the parent's computed style (undefined for the root).
   * `extra` is CSS added last, for the root.
   */
  node(node: Node, parent: Styles | undefined, extra = '', force = false): Node | null {
    if (node.nodeType === 3) {
      const text = (node as Text).data.replace(INVALID_XML, '');
      this.addText(text);
      return this.doc.createTextNode(text);
    }
    if (node.nodeType !== 1) return null;
    const el = node as Element;
    const tag = el.localName;
    const ns = el.namespaceURI;
    if (ns === XHTML && SKIP.has(tag)) return null;
    if (parent && this.options.filter && !this.options.filter(el)) return null;
    const win = el.ownerDocument.defaultView;
    if (!win) return null;
    const computed = win.getComputedStyle(el);
    if (computed.display === 'none' && !force) return null;
    const styles = this.stylesOf(el, computed, parent);
    this.docs.add(el.ownerDocument);

    const replaced = this.replacement(el);
    const clone = replaced ?? (this.doc.importNode(el, false) as Element);
    const cloneTag = replaced ? 'img' : tag;
    clone.removeAttribute('style');
    if (el.id) this.ids.add(el.id);

    const css =
      this.declarationsOf(styles, cloneTag, ns, parent) +
      geometry(computed, cloneTag, ns) +
      (ns === XHTML ? this.overflowCss(el, styles, computed) + this.widgetCss(el, styles, computed) : '') +
      extra;
    this.families.add(familyNames(styles.get('font-family') ?? '')[0] ?? '');
    if (ns === SVG) for (const [, id] of css.matchAll(REF)) this.refs.add(id!);
    const classes = [this.classFor(css, 'c')];
    const pseudo = this.pseudoStyles(el, win, styles);
    if (pseudo) classes.push(this.classFor('', 'p', pseudo));
    clone.setAttribute('class', classes.join(' '));

    if (tag === 'img' && ns === XHTML) {
      const img = el as HTMLImageElement;
      clone.removeAttribute('srcset');
      clone.removeAttribute('sizes');
      clone.removeAttribute('loading');
      this.embedAttribute(clone, 'src', img.currentSrc || img.src);
    } else if (ns === SVG) {
      for (const attr of Array.from(el.attributes)) {
        if (attr.localName === 'href') {
          if (attr.value.startsWith('#')) this.refs.add(attr.value.slice(1));
          else if (tag === 'image' || tag === 'feImage') {
            this.embedAttribute(clone, attr.name, new URL(attr.value, el.baseURI).href, attr.namespaceURI);
          }
        }
        for (const [, id] of attr.value.matchAll(REF)) this.refs.add(id!);
      }
    }
    this.formState(el, clone);

    if (!replaced && tag !== 'textarea') {
      for (const child of Array.from(this.children(el))) {
        const copy = this.node(child, styles);
        if (copy) clone.appendChild(copy);
      }
      this.scroll(el, clone, styles);
    }
    return clone;
  }

  /** Copies SVG definitions used inside the copy but defined elsewhere on the page (like an icon sprite). */
  defs(root: Element): Element[] {
    const scope = root.getRootNode() as Document | ShadowRoot;
    const found: Element[] = [];
    for (let round = 0; round < 5; round++) {
      const missing = [...this.refs].filter((id) => !this.ids.has(id));
      if (!missing.length) break;
      for (const id of missing) {
        this.ids.add(id);
        const target = scope.getElementById?.(id) ?? root.ownerDocument.getElementById(id);
        if (!target) continue;
        const parentStyle = target.parentElement
          ? snapshot(target.ownerDocument.defaultView!.getComputedStyle(target.parentElement))
          : undefined;
        const copy = this.node(target, parentStyle, '', true);
        if (copy) found.push(copy as Element);
      }
    }
    return found;
  }
}

/** Copies an element for a screenshot. `rootCss` is added to the root's style (size, margin reset). */
export async function cloneElement(root: Element, rootCss: string, options: CloneOptions): Promise<CloneResult> {
  const cloner = new Cloner(options);
  const clone = cloner.node(root, undefined, rootCss, true) as Element;
  const defs = cloner.defs(root);
  await Promise.all(cloner.tasks);
  cloner.families.delete('');
  return {
    clone,
    doc: cloner.doc,
    css: cloner.css,
    families: cloner.families,
    codePoints: cloner.codePoints,
    docs: cloner.docs,
    defs,
  };
}
