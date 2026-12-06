/**
 * Classic <script> build: `<script src="https://cdn.jsdelivr.net/npm/html2shot"></script>` defines `window.html2shot`.
 * Add `data-html2canvas` to also define `window.html2canvas`, so existing html2canvas code works unchanged.
 */
import html2shot, { clearCache, toBlob, toCanvas, toDataUrl, toJpeg, toPng, toSvg, toWebp } from './index.js';

const api = Object.assign(html2shot, { toCanvas, toPng, toJpeg, toWebp, toBlob, toSvg, toDataUrl, clearCache });
const globals = window as unknown as Record<string, unknown>;
globals.html2shot = api;

const script = typeof document === 'undefined' ? null : (document.currentScript as HTMLScriptElement | null);
if (script?.dataset.html2canvas !== undefined) globals.html2canvas = api;
