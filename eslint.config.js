// ESLint checks code for problems the type checker doesn't catch.
// Its job here: block the `any` type, which the course requirements forbid.
import { defineConfig } from 'eslint/config';
import tseslint from 'typescript-eslint';
import svelte from 'eslint-plugin-svelte';
import astro from 'eslint-plugin-astro';

export default defineConfig(
  // Skip build output, installed packages, and generated files.
  {
    ignores: ['dist/', '.astro/', 'node_modules/', 'playwright-report/', 'test-results/', 'src/lib/database.types.ts']
  },

  // Teach ESLint to read TypeScript, Svelte and Astro files.
  {
    files: ['**/*.ts'],
    languageOptions: { parser: tseslint.parser }
  },
  ...svelte.configs.base,
  {
    files: ['**/*.svelte'],
    languageOptions: { parserOptions: { parser: tseslint.parser } }
  },
  ...astro.configs.base,

  // The rule: no `any` anywhere. Use `unknown` and narrow it instead.
  {
    files: ['**/*.ts', '**/*.svelte', '**/*.astro'],
    plugins: { '@typescript-eslint': tseslint.plugin },
    rules: { '@typescript-eslint/no-explicit-any': 'error' }
  }
);
