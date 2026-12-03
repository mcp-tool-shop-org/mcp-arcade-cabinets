import js from '@eslint/js';
import globals from 'globals';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  {
    ignores: [
      '**/dist/**',
      '**/node_modules/**',
      '**/.venv/**',
      'fixtures/**',
      'film/**',
      'site/**',
      '.claude/**',
      '.swarm/',
      '.swarm/**',
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  // The root's scripts and each package's own (packages/launcher/scripts).
  { files: ['**/scripts/**/*.{mjs,mts}'], languageOptions: { globals: globals.node } },
  { files: ['apps/**/*.ts'], languageOptions: { globals: globals.browser } },
  {
    files: ['packages/compact/src/sim/**/*.ts'],
    rules: {
      'no-restricted-syntax': [
        'error',
        {
          selector: "BinaryExpression[operator='/']",
          message:
            'Float division (/) is banned in compact/src/sim; use integer shifts or subtraction.',
        },
        {
          selector: "AssignmentExpression[operator='/=']",
          message:
            'Float division (/=) is banned in compact/src/sim; use integer shifts or subtraction.',
        },
        {
          selector: "CallExpression[callee.property.name='sort']",
          message:
            'Array/TypedArray .sort() is banned in compact/src/sim for deterministic execution.',
        },
      ],
      'no-restricted-properties': [
        'error',
        { object: 'Math', property: 'random', message: 'Use SimState integer mulberry32 PRNG.' },
        {
          object: 'Math',
          property: 'sin',
          message: 'Floating-point Math.sin is banned in compact/src/sim.',
        },
        {
          object: 'Math',
          property: 'cos',
          message: 'Floating-point Math.cos is banned in compact/src/sim.',
        },
        {
          object: 'Math',
          property: 'tan',
          message: 'Floating-point Math.tan is banned in compact/src/sim.',
        },
        {
          object: 'Math',
          property: 'atan2',
          message: 'Floating-point Math.atan2 is banned in compact/src/sim.',
        },
        {
          object: 'Math',
          property: 'pow',
          message: 'Floating-point Math.pow is banned in compact/src/sim.',
        },
        {
          object: 'Math',
          property: 'sqrt',
          message: 'Floating-point Math.sqrt is banned in compact/src/sim.',
        },
        {
          object: 'Math',
          property: 'hypot',
          message: 'Floating-point Math.hypot is banned in compact/src/sim.',
        },
        {
          object: 'Math',
          property: 'fround',
          message: 'Floating-point Math.fround is banned in compact/src/sim.',
        },
        {
          object: 'Math',
          property: 'floor',
          message: 'Floating-point Math.floor is banned in compact/src/sim.',
        },
        {
          object: 'Math',
          property: 'ceil',
          message: 'Floating-point Math.ceil is banned in compact/src/sim.',
        },
        {
          object: 'Math',
          property: 'round',
          message: 'Floating-point Math.round is banned in compact/src/sim.',
        },
      ],
    },
  },
  { rules: { '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_' }] } },
);
