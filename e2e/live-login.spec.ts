import { expect, test } from '@playwright/test';
import { waitForPageReady } from './support/ready';

// One check against the REAL Supabase project, to prove the site and the database
// still talk to each other. Skipped unless a test account is provided:
//   E2E_EMAIL and E2E_PASSWORD (GitHub: repository secrets; locally: environment variables)
// The site must also be built with the real PUBLIC_SUPABASE_URL and key.

const email = process.env.E2E_EMAIL;
const password = process.env.E2E_PASSWORD;

test('a real test account can log in and reach its home page', async ({ page }) => {
  test.skip(!email || !password, 'E2E_EMAIL and E2E_PASSWORD are not set');

  await page.goto('/login');
  await waitForPageReady(page);
  await page.getByLabel('Email').fill(email ?? '');
  await page.getByLabel('Password').fill(password ?? '');
  await page.getByRole('button', { name: 'Log in' }).click();

  await expect(page).toHaveURL(/\/(jobs|my-jobs)\/?$/);
  await expect(page.getByRole('button', { name: 'Log out' })).toBeVisible();
});
