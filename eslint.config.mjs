// Lint for the CRM code. Kept small on purpose: it catches the mistakes that already cost us bugs (a promise nobody waits for, a hook with
// wrong dependencies) and nothing about style (prettier does that). The users / auth code of the other developer is not linted here.
import tseslint from 'typescript-eslint';
import reactHooks from 'eslint-plugin-react-hooks';

const usersCode = [
  'apps/backend/src/modules/users/**',
  'apps/backend/src/modules/auth/**',
  'apps/backend/src/modules/portal/**',
  'apps/frontend/src/features/auth/**',
  'apps/frontend/src/features/user-management/**',
  'apps/frontend/src/features/portal/**',
];

export default tseslint.config(
  {ignores: ['**/dist/**', '**/node_modules/**', 'apps/frontend/public/**', 'apps/backend/ocr/**', ...usersCode]},
  {
    files: ['apps/backend/src/**/*.ts'],
    languageOptions: {parser: tseslint.parser, parserOptions: {project: './apps/backend/tsconfig.json', tsconfigRootDir: import.meta.dirname, allowDefaultProject: true}},
    plugins: {'@typescript-eslint': tseslint.plugin},
    rules: {
      '@typescript-eslint/no-floating-promises': 'warn',
      '@typescript-eslint/no-misused-promises': ['warn', {checksVoidReturn: false}],
    },
  },
  {
    // the tests are outside the compiled project: they are read without type information
    files: ['apps/backend/test/**/*.ts'],
    languageOptions: {parser: tseslint.parser},
  },
  {
    files: ['apps/frontend/src/**/*.{ts,tsx}'],
    languageOptions: {parser: tseslint.parser, parserOptions: {project: './apps/frontend/tsconfig.json', tsconfigRootDir: import.meta.dirname}},
    plugins: {'@typescript-eslint': tseslint.plugin, 'react-hooks': reactHooks},
    rules: {
      'react-hooks/rules-of-hooks': 'error',
      'react-hooks/exhaustive-deps': 'warn',
      '@typescript-eslint/no-floating-promises': 'warn',
    },
  },
);
