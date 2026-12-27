import js from '@eslint/js';
import globals from 'globals';

export default [
  {
    ignores: ['**/dist/', '**/playwright-report/', '**/test-results/'],
  },

  js.configs.recommended,

  /* ── Website demo ─────────────────────────────────────────────────── */
  {
    files: ['apps/website/src/**/*.js'],
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: 'module',
      globals: {
        ...globals.browser,
      },
    },
    rules: {
      // Warnings, but `npm run lint` allows none (--max-warnings 0 in package.json).
      'no-unused-vars': 'warn',
      'no-empty': 'warn',
      'no-case-declarations': 'warn',
    },
  },

  /* ── Cross-file globals ───────────────────────────────────────── */
  // The 4 public globals, each set on window in one place (ADR 0003).
  // The app code reads them by bare name.
  {
    files: ['apps/website/src/{app,ui,views,services,utils}/**/*.js'],
    languageOptions: {
      globals: {
        CircuitApp: 'readonly',
        CircuitLabData: 'readonly',
        ThreeViewer: 'readonly',
        CircuitSimulator: 'readonly',
      },
    },
  },

  /* ── Tests and config ─────────────────────────────────────────── */
  // Test callbacks passed to page.evaluate() run in the browser, so both sets apply.
  {
    files: ['apps/website/tests/**/*.js', '**/*.config.js', 'apps/**/*.mjs', 'packages/*/test/**/*.mjs', 'packages/*/dev/**/*.mjs'],
    languageOptions: {
      globals: { ...globals.node, ...globals.browser },
    },
  },
];
