import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import importPlugin from 'eslint-plugin-import';
import globals from 'globals';

export default tseslint.config(
  {
    ignores: ['node_modules/**', '.webpack/**', 'out/**', 'dist/**', 'demo/**'],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  importPlugin.flatConfigs.recommended,
  importPlugin.flatConfigs.electron,
  importPlugin.flatConfigs.typescript,
  {
    files: ['**/*.{ts,tsx,js,mjs}'],
    languageOptions: {
      globals: { ...globals.browser, ...globals.node },
    },
  },
  {
    // eslint-plugin-import's resolver ignores package.json "exports" maps, so it
    // flags packages that only publish one (Electron Forge). TypeScript resolves
    // them and reports real unresolved imports, as typescript-eslint recommends.
    files: ['**/*.{ts,tsx}'],
    rules: {
      'import/no-unresolved': 'off',
    },
  }
);