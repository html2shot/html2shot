# Contributing to html2shot

Thanks for helping. Small, focused pull requests are the easiest to review.

## Good first contributions

- **A page that renders wrong.** Open an issue with a minimal HTML snippet, the browser and a screenshot of both the page and html2shot's output. Even better, add it to `bench/fixtures.mjs` so it is tested from then on.
- **A speed-up.** `npm run bench` prints the time per page; the large page is the one to watch.
- **A framework recipe** for the README: React, Vue, Svelte, Angular.

## Project layout

- `src/index.ts` is the public API: `toCanvas`, `toPng`, `toJpeg`, `toWebp`, `toBlob`, `toSvg`, `toDataUrl` and the html2canvas-compatible default export.
- `src/clone.ts` copies the element into an inert document, with every computed style written as a shared class.
- `src/styles.ts` decides which properties to write: only those the copy wouldn't get anyway.
- `src/resources.ts` embeds images, CSS backgrounds and fonts as data URLs.
- `src/global.ts` is the classic `<script>` build.
- `test/html2shot.test.js` runs in Node: resource embedding, fonts, the classic build.
- `test/browser/run.mjs` runs in real Chromium, WebKit and Firefox: every benchmark page compared pixel by pixel with the browser's own screenshot, and every option.
- `bench/` compares html2shot with other libraries. `bench/fixtures.mjs` holds the test pages.
- `docs/` is the live demo at https://html2shot.github.io/html2shot/, served by GitHub Pages from the main branch. After changing `src/`, run `npm run docs` to update `docs/html2shot.global.js`; a test fails when it is out of date.
- `scripts/size.mjs` fails the build if the bundle grows past its size limit.

## Setup

```sh
git clone https://github.com/html2shot/html2shot.git
cd html2shot
npm install
npx playwright-core install chromium webkit firefox   # once, for the browser tests and the benchmark
npm test
npm run test:browser
npm run bench            # or: node bench/run.mjs chromium html2shot
```

## Checks

`npm run check` runs lint, formatting, types, tests with coverage, the size limit and the package checks. CI also runs the browser tests.

## Rules of thumb

- No runtime dependencies. Check `npm run size` after a change.
- Measure, don't guess: a rendering change should keep or raise every score in `npm run bench`, in every browser.
- Never change the page being captured, not even for a moment.
- Keep the README's numbers honest: copy them from `bench/results.json`.

## Releasing

Maintainers: bump the version in `package.json`, add a CHANGELOG entry, commit, then push a tag `vX.Y.Z`. The release workflow checks, publishes to npm and creates the GitHub release.
