import playwright from 'eslint-plugin-playwright';
import tsParser from '@typescript-eslint/parser';

const eslintConfig = [
  playwright.configs['flat/recommended'],
  {
    files: ['**/*.ts', '**/*.js'],
    languageOptions: {
      parser: tsParser,
      ecmaVersion: 'latest',
      parserOptions: { project: ['./tsconfig.json'] }
    },
    // Override or add rules here
    rules: {}
  }
];

export default eslintConfig;
