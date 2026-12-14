import { expect, test } from '@playwright/test';
import { waitForPageReady } from './support/ready';

// Pages and checks that work with nobody logged in and no database.

test.describe('when logged out', () => {
  test('the home page sends visitors to Log in', async ({ page }) => {
    await page.goto('/');
    await expect(page).toHaveURL(/\/login/);
    await expect(page.getByRole('heading', { name: 'ConeZone' })).toBeVisible();
  });

  test('a protected page sends visitors to Log in and remembers where they were going', async ({ page }) => {
    await page.goto('/jobs');
    await expect(page).toHaveURL(/\/login\?redirectTo=%2Fjobs/);
  });
});

test.describe('Log in page', () => {
  test('has labelled fields and a link to Sign up', async ({ page }) => {
    await page.goto('/login');
    await waitForPageReady(page);
    await expect(page.getByLabel('Email')).toBeVisible();
    await expect(page.getByLabel('Password')).toBeVisible();

    await page.getByRole('link', { name: 'Sign up' }).click();
    await expect(page).toHaveURL(/\/signup/);
    await expect(page.getByRole('heading', { name: 'Create your account' })).toBeVisible();
  });

  test('asks for both fields before trying to log in', async ({ page }) => {
    await page.goto('/login');
    await waitForPageReady(page);
    await page.getByRole('button', { name: 'Log in' }).click();
    await expect(page.getByRole('alert')).toHaveText('Enter your email and password.');
  });
});

test.describe('Sign up page', () => {
  test('shows an error next to each invalid field', async ({ page }) => {
    await page.goto('/signup');
    await waitForPageReady(page);
    await page.getByLabel('Email').fill('not-an-email');
    await page.getByLabel('Password').fill('short');
    await page.getByRole('button', { name: 'Sign up' }).click();

    await expect(page.getByText('Enter your name (up to 100 characters).')).toBeVisible();
    await expect(page.getByText('Enter a valid email address.')).toBeVisible();
    await expect(page.getByText('Password must be at least 8 characters.')).toBeVisible();
    await expect(page.getByLabel('Email')).toHaveAttribute('aria-invalid', 'true');
  });
});

test('an unknown address shows the Not found page', async ({ page }) => {
  const response = await page.goto('/no-such-page');
  expect(response?.status()).toBe(404);
  await expect(page.getByRole('heading', { name: 'Not found' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Go back home' })).toBeVisible();
});
