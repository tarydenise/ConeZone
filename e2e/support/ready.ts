import { expect, type Page } from '@playwright/test';

/**
 * Wait until every Svelte island on the page has started (Astro removes the "ssr" mark).
 * Before that, clicking Log in sends the form the plain browser way and the test fails.
 */
export async function waitForPageReady(page: Page): Promise<void> {
  await expect(page.locator('astro-island[ssr]')).toHaveCount(0);
}
