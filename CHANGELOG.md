# Changelog

All notable changes to html2shot are listed here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project uses [semantic versioning](https://semver.org/).

## [1.0.0] - 2026-12-06

First public release.

### Added

- `toCanvas`, `toPng`, `toJpeg`, `toWebp`, `toBlob`, `toSvg` and `toDataUrl`: screenshot any element, rendered by the browser itself through SVG `foreignObject`.
- A default export compatible with html2canvas: `html2shot(element, options)` returns a canvas with a white background and accepts html2canvas's options, including `canvas`, `ignoreElements` and `onclone`.
- Compact output: computed styles are written once per distinct style as shared classes, leaving out whatever the copy inherits or gets from the browser anyway.
- Web fonts embedded automatically, including from cross-origin stylesheets like Google Fonts, limited to the faces and `unicode-range` subsets the screenshot uses.
- Images, `srcset` and `<picture>`, lazy images, CSS backgrounds, masks and border images, SVG sprites and gradients defined elsewhere on the page, canvas, video frames and same-origin iframes.
- Shadow DOM with slots, form values (with checkboxes, radio buttons and sliders drawn in Firefox, which leaves native controls out of SVG images), scrolled containers, `::before`, `::after`, `::marker`, `::placeholder`, `::first-letter` and `::first-line`.
- `filter`, `style`, `width`, `height`, `scale`, `backgroundColor`, `proxy`, `placeholder`, `onError`, `imageTimeout`, `fonts`, `cache` and `clearCache()`.
- Classic `<script>` build defining `window.html2shot`, and `window.html2canvas` with `data-html2canvas`.
- A benchmark against snapdom, html-to-image, modern-screenshot, html2canvas-pro and html2canvas in Chromium, WebKit and Firefox, and pixel-comparison tests in real browsers.

[1.0.0]: https://github.com/html2shot/html2shot/releases/tag/v1.0.0
