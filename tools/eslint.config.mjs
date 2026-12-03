import node from 'eslint-plugin-n';
import tsParser from '@typescript-eslint/parser';

const recommendedNodeConfig = node.configs['flat/recommended-module'];

export default [
  {
    ...recommendedNodeConfig,
    files: ['**/*.mts'],
    languageOptions: {
      ...recommendedNodeConfig.languageOptions,
      parser: tsParser,
      parserOptions: {
        project: false
      }
    },
    rules: {
      'n/no-unpublished-import': 'off',
      'n/no-unpublished-require': 'off'
    }
  }
];
