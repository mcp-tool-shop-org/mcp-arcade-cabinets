import js from '@eslint/js';
import globals from 'globals';
import tseslint from 'typescript-eslint';

const BANNED_MATH_FLOAT_PROPS = [
  'sin',
  'cos',
  'tan',
  'atan2',
  'pow',
  'sqrt',
  'hypot',
  'fround',
  'floor',
  'ceil',
  'round',
  'log',
  'log2',
  'log10',
  'log1p',
  'exp',
  'expm1',
  'cbrt',
  'trunc',
  'asin',
  'acos',
  'atan',
  'asinh',
  'acosh',
  'atanh',
  'sinh',
  'cosh',
  'tanh',
  'sign',
  'PI',
  'E',
  'LN2',
  'LN10',
  'LOG2E',
  'LOG10E',
  'SQRT1_2',
  'SQRT2',
];

export default tseslint.config(
  {
    ignores: [
      '**/dist/**',
      '**/coverage/**',
      'junit.xml',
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
          selector: "BinaryExpression[operator='**']",
          message:
            'Exponentiation (**) is banned in compact/src/sim; use integer multiplication or bit shifts.',
        },
        {
          selector: "AssignmentExpression[operator='**=']",
          message:
            'Exponentiation (**=) is banned in compact/src/sim; use integer multiplication or bit shifts.',
        },
        {
          selector: "CallExpression[callee.property.name='sort']",
          message:
            'Array/TypedArray .sort() is banned in compact/src/sim for deterministic execution.',
        },
        {
          selector: "CallExpression[callee.name='parseFloat']",
          message: 'parseFloat is banned in compact/src/sim; use integer arithmetic only.',
        },
        {
          selector: "Identifier[name='Float32Array']",
          message: 'Float32Array is banned in compact/src/sim; use integer typed arrays.',
        },
        {
          selector: "Identifier[name='Float64Array']",
          message: 'Float64Array is banned in compact/src/sim; use integer typed arrays.',
        },
        {
          selector:
            'Literal[raw=/^(?!0[xXbBoO])(?:[0-9_]*\\.[0-9_]*(?:[eE][+-]?[0-9_]+)?|[0-9_]+[eE]-[0-9_]+)$/]',
          message: 'Non-integer numeric literals are banned in compact/src/sim.',
        },
      ],
      'no-restricted-properties': [
        'error',
        { object: 'Math', property: 'random', message: 'Use SimState integer mulberry32 PRNG.' },
        {
          object: 'Number',
          property: 'parseFloat',
          message: 'Number.parseFloat is banned in compact/src/sim; use integer arithmetic only.',
        },
        ...BANNED_MATH_FLOAT_PROPS.map((property) => ({
          object: 'Math',
          property,
          message: `Floating-point Math.${property} is banned in compact/src/sim.`,
        })),
      ],
    },
  },
  { rules: { '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_' }] } },
);
