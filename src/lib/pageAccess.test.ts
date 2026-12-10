import { describe, it, expect } from 'vitest';
import { PAGE_ACCESS } from './pageAccess.ts';

// Every page file, found by Vite. Nothing is loaded; we only use the file names.
const pageFiles = Object.keys(import.meta.glob('../pages/**/*.astro'));

/** '../pages/jobs/index.astro' -> '/jobs', '../pages/index.astro' -> '/' */
function toPath(file: string): string {
  const path = file
    .replace('../pages', '')
    .replace(/\.astro$/, '')
    .replace(/\/index$/, '');
  return path === '' ? '/' : path;
}

const pages = pageFiles.map(toPath);

describe('page access rules', () => {
  it('finds the page files', () => {
    expect(pages.length).toBeGreaterThan(0);
  });

  for (const page of pages) {
    it(`${page} has an access rule`, () => {
      expect(PAGE_ACCESS[page], `Add '${page}' to PAGE_ACCESS in src/lib/pageAccess.ts`).toBeDefined();
    });
  }

  it('has no rules for pages that no longer exist', () => {
    const stale = Object.keys(PAGE_ACCESS).filter((path) => !pages.includes(path));
    expect(stale).toEqual([]);
  });
});