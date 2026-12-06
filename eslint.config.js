import js from '@eslint/js';
import tseslint from 'typescript-eslint';

/** Browser globals used by the library and by code that Playwright runs inside the page. */
const browser = {
  window: 'readonly',
  document: 'readonly',
  navigator: 'readonly',
  performance: 'readonly',
  getComputedStyle: 'readonly',
  requestAnimationFrame: 'readonly',
  Image: 'readonly',
  FileReader: 'readonly',
  XMLSerializer: 'readonly',
  CSSStyleSheet: 'readonly',
  html2shot: 'readonly',
};

export default tseslint.config(
  { ignores: ['dist/', 'coverage/', 'node_modules/', 'docs/*.global.js'] },
  js.configs.recommended,
  ...tseslint.configs.strict,
  {
    languageOptions: {
      globals: {
        ...browser,
        setTimeout: 'readonly',
        clearTimeout: 'readonly',
        console: 'readonly',
        process: 'readonly',
        URL: 'readonly',
        Buffer: 'readonly',
        Response: 'readonly',
        btoa: 'readonly',
        fetch: 'readonly',
        globalThis: 'readonly',
      },
    },
    rules: { '@typescript-eslint/no-non-null-assertion': 'off' },
  },
  {
    // The benchmark and browser tests build code strings and run them in the page.
    files: ['bench/**', 'test/browser/**'],
    rules: { 'no-new-func': 'off', '@typescript-eslint/no-implied-eval': 'off' },
  },
);
