import nx from '@nx/eslint-plugin';
import tsParser from '@typescript-eslint/parser';
import eslintPluginUnicorn from 'eslint-plugin-unicorn';
import sonarjs from 'eslint-plugin-sonarjs';
import packageJson from 'eslint-package-json';
import eslintConfigPrettier from 'eslint-config-prettier/flat';
import angularTemplate from '@html-eslint/eslint-plugin-angular-template';
import templateParser from '@angular-eslint/template-parser';

const DEFAULT_UNICORN_RULE_OVERRIDES = {
  'unicorn/prefer-string-raw': 'off',
  'unicorn/consistent-function-scoping': 'off',
  'unicorn/prevent-abbreviations': 'off',
  'unicorn/catch-error-name': 'warn',
  'unicorn/prefer-top-level-await': 'off',
  'unicorn/numeric-separators-style': 'warn',
  'unicorn/prefer-ternary': 'warn',
  'unicorn/no-null': 'off',
  'unicorn/prefer-set-has': 'warn',
  'unicorn/better-regex': 'warn',
  'unicorn/no-negated-condition': 'warn',
  'unicorn/no-useless-undefined': 'off',
  'unicorn/name-replacements': 'off',
  'unicorn/consistent-class-member-order': 'off',
  'unicorn/consistent-boolean-name': 'off',
  'unicorn/no-non-function-verb-prefix': 'off'
};

const DEFAULT_SONARJS_RULE_OVERRIDES = {
  'sonarjs/todo-tag': 'off',
  'sonarjs/deprecation': 'warn',
  'sonarjs/cognitive-complexity': 'warn',
  'sonarjs/no-commented-code': 'warn',
  'sonarjs/prefer-regexp-exec': 'warn',
  'sonarjs/no-selector-parameter': 'off',
  'sonarjs/no-inverted-boolean-check': 'off'
};

const DEFAULT_JS_RULE_OVERRIDES = {
  'arrow-body-style': 'off',
  complexity: 'off',
  'constructor-super': 'error',
  'default-case-last': 'error',
  'dot-notation': 'off',
  eqeqeq: ['error', 'smart'],
  'guard-for-in': 'error',
  'id-match': 'error',
  'max-classes-per-file': 'off',
  'max-lines-per-function': ['warn', { max: 200 }],
  'max-params': ['error', { max: 10 }],
  'no-bitwise': 'error',
  'no-caller': 'error',
  'no-cond-assign': 'error',
  'no-console': 'off',
  'no-debugger': 'error',
  'no-duplicate-case': 'error',
  'no-empty': 'error',
  'no-empty-pattern': 'error',
  'no-eval': 'error',
  'no-fallthrough': 'error',
  'no-invalid-this': 'error',
  'no-irregular-whitespace': 'off',
  'no-multi-str': 'error',
  'no-new-wrappers': 'error',
  'no-restricted-imports': ['error', 'rxjs/Rx'],
  'no-self-assign': 'error',
  'no-sequences': 'error',
  'no-shadow': 'error',
  'no-throw-literal': 'error',
  'no-undef-init': 'error',
  'no-underscore-dangle': 'off',
  'no-unsafe-finally': 'error',
  'no-unused-labels': 'error',
  'no-use-before-define': 'off',
  'no-var': 'error',
  'object-shorthand': 'off',
  ...DEFAULT_UNICORN_RULE_OVERRIDES,
  ...DEFAULT_SONARJS_RULE_OVERRIDES
};

export default [
  ...nx.configs['flat/base'],
  ...nx.configs['flat/typescript'],
  ...nx.configs['flat/javascript'],
  { ...sonarjs.configs.recommended, files: ['**/*.{js,mjs,cjs,jsx,ts,tsx,html}'] },
  { ...eslintPluginUnicorn.configs.recommended, files: ['**/*.{js,mjs,cjs,jsx,ts,tsx,html}'] },
  {
    ignores: ['**/dist', 'coverage', '.angular', '.nx', '**/vitest.config.*.timestamp*']
  },
  {
    files: ['**/*.ts', '**/*.tsx', '**/*.js', '**/*.jsx'],
    rules: {
      '@nx/enforce-module-boundaries': [
        'error',
        {
          allow: ['^.*/eslint(\\.base)?\\.config\\.[cm]?js$'],
          depConstraints: [
            {
              sourceTag: 'ts',
              onlyDependOnLibsWithTags: ['ts', 'domain'],
              bannedExternalImports: ['*angular*']
            },
            {
              sourceTag: 'domain',
              onlyDependOnLibsWithTags: ['domain']
            },
            {
              sourceTag: '*',
              onlyDependOnLibsWithTags: ['*']
            }
          ],
          enforceBuildableLibDependency: false,
          banTransitiveDependencies: true,
          checkNestedExternalImports: true
        }
      ],
      ...DEFAULT_JS_RULE_OVERRIDES
    }
  },
  {
    files: ['**/*.js', '**/*.mjs', '**/*.jsx'],
    rules: {
      ...DEFAULT_JS_RULE_OVERRIDES
    }
  },
  {
    files: ['**/*.ts', '**/*.tsx'],
    languageOptions: {
      parser: tsParser,
      ecmaVersion: 'latest',
      parserOptions: { project: ['./tsconfig.*?.json'] }
    },
    rules: {
      '@typescript-eslint/array-type': ['error', { default: 'array' }],
      '@typescript-eslint/await-thenable': 'error',
      '@typescript-eslint/consistent-type-assertions': 'off',
      '@typescript-eslint/consistent-type-definitions': 'error',
      '@typescript-eslint/dot-notation': 'warn',
      '@typescript-eslint/explicit-member-accessibility': ['off', { accessibility: 'explicit' }],
      '@typescript-eslint/member-ordering': 'off',
      '@typescript-eslint/naming-convention': [
        'error',
        {
          selector: 'variable',
          format: ['camelCase', 'UPPER_CASE']
        }
      ],
      '@typescript-eslint/no-for-in-array': 'error',
      '@typescript-eslint/no-inferrable-types': ['warn', { ignoreParameters: true }],
      '@typescript-eslint/no-unsafe-call': 'off',
      '@typescript-eslint/no-unsafe-return': 'off',
      '@typescript-eslint/no-unsafe-member-access': 'off',
      '@typescript-eslint/unbound-method': 'off',
      '@typescript-eslint/no-unsafe-assignment': 'off',
      '@typescript-eslint/no-shadow': ['error', { hoist: 'all' }],
      '@typescript-eslint/no-unnecessary-type-assertion': 'error',
      '@typescript-eslint/no-use-before-define': 'off',
      '@typescript-eslint/no-var-requires': 'off',
      '@typescript-eslint/prefer-for-of': 'error',
      '@typescript-eslint/prefer-function-type': 'error',
      '@typescript-eslint/restrict-template-expressions': 'off',
      '@typescript-eslint/require-array-sort-compare': ['error', { ignoreStringArrays: true }],
      '@typescript-eslint/unified-signatures': 'error',
      '@typescript-eslint/no-explicit-any': 'warn',
      '@typescript-eslint/no-array-delete': 'error',
      '@typescript-eslint/no-base-to-string': 'error',
      '@typescript-eslint/no-duplicate-type-constituents': 'error',
      '@typescript-eslint/no-floating-promises': 'error',
      'no-implied-eval': 'off',
      '@typescript-eslint/no-implied-eval': 'error',
      '@typescript-eslint/no-misused-promises': 'error',
      '@typescript-eslint/no-redundant-type-constituents': 'error',
      '@typescript-eslint/no-unsafe-enum-comparison': 'error',
      '@typescript-eslint/no-unsafe-unary-minus': 'error',
      'no-throw-literal': 'off',
      '@typescript-eslint/only-throw-error': 'error',
      'prefer-promise-reject-errors': 'off',
      '@typescript-eslint/prefer-promise-reject-errors': 'error',
      'require-await': 'off',
      '@typescript-eslint/require-await': 'error',
      '@typescript-eslint/restrict-plus-operands': 'error'
    }
  },
  {
    files: ['**/*.html'],
    languageOptions: {
      parser: templateParser
    },
    plugins: {
      '@html-eslint/angular-template': angularTemplate
    },
    rules: {
      ...angularTemplate.configs.recommended.rules,
      ...DEFAULT_SONARJS_RULE_OVERRIDES,
      ...DEFAULT_UNICORN_RULE_OVERRIDES,
      'sonarjs/no-unenclosed-multiline-block': 'off',
      'sonarjs/no-same-line-conditional': 'off',
      'sonarjs/no-element-overwrite': 'off',
      'sonarjs/code-eval': 'off',
      'unicorn/single-line-block-comment-style': 'off'
    }
  },
  packageJson.configs.recommended,
  {
    files: ['**/package.json'],
    rules: {
      'package-json/dependency-version-range': [
        'error',
        {
          range: 'consistent'
        }
      ]
    }
  },
  eslintConfigPrettier
];
