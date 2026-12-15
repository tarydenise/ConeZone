import { expect, test, type Page } from '@playwright/test';
import { mockSupabase, recoveryLink, type MockData, type MockUser } from './support/mockSupabase';

// Forgot password and reset password, with Supabase mocked.
// Supabase itself sends the email and checks the link; these tests start from the link it would send.

const worker: MockUser = {
  id: '00000000-0000-4000-8000-000000000002',
  email: 'worker@example.com',
  password: 'worker-pass',
  name: 'Wes Worker',
  role: 'field_worker',
  is_active: true
};

const fresh = (): MockData => ({ users: [worker], resetEmails: [] });

async function logIn(page: Page, email: string, password: string): Promise<void> {
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill(password);
  await page.getByRole('button', { name: 'Log in' }).click();
}

test('Log in links to Forgot password, which sends the reset email', async ({ page }) => {
  const data = fresh();
  await mockSupabase(page, data);
  await page.goto('/login');
  await page.getByRole('link', { name: 'Forgot password?' }).click();
  await expect(page).toHaveURL(/\/forgot-password\/?$/);
  await expect(page.getByRole('heading', { name: 'Reset your password' })).toBeVisible();

  await page.getByLabel('Email').fill('  Worker@Example.com ');
  await page.getByRole('button', { name: 'Send reset link' }).click();
  await expect(page.getByRole('status')).toHaveText('Check your email');
  await expect(page.getByText('worker@example.com')).toBeVisible();
  expect(data.resetEmails).toEqual(['worker@example.com']);
});

test('Forgot password checks the email first, and says the same for an unknown account', async ({ page }) => {
  const data = fresh();
  await mockSupabase(page, data);
  await page.goto('/forgot-password');

  await page.getByRole('button', { name: 'Send reset link' }).click();
  await expect(page.getByRole('alert')).toHaveText('Enter a valid email address.');
  expect(data.resetEmails).toEqual([]);

  await page.getByLabel('Email').fill('nobody@example.com');
  await page.getByRole('button', { name: 'Send reset link' }).click();
  await expect(page.getByRole('status')).toHaveText('Check your email'); // doesn't reveal who has an account
});

test('the email\'s link sets a new password, and only the new one logs in', async ({ page }) => {
  await mockSupabase(page, fresh());
  await page.goto(recoveryLink(worker));
  await expect(page.getByRole('heading', { name: 'Choose a new password' })).toBeVisible();

  await page.getByLabel(/^New password/).fill('short');
  await page.getByRole('button', { name: 'Save new password' }).click();
  await expect(page.getByText('Password must be at least 8 characters.')).toBeVisible();

  await page.getByLabel(/^New password/).fill('fresh-pass-1');
  await page.getByLabel('Confirm new password').fill('fresh-pass-2');
  await page.getByRole('button', { name: 'Save new password' }).click();
  await expect(page.getByText('Passwords do not match.')).toBeVisible();

  await page.getByLabel('Confirm new password').fill('fresh-pass-1');
  await page.getByRole('button', { name: 'Save new password' }).click();
  await expect(page).toHaveURL(/\/login\?reset=done$/);
  await expect(page.getByRole('status')).toHaveText('Your password was changed. Log in with your new password.');

  await logIn(page, worker.email, worker.password);
  await expect(page.getByRole('alert')).toHaveText('Email or password is incorrect.');
  await logIn(page, worker.email, 'fresh-pass-1');
  await expect(page).toHaveURL(/\/my-jobs\/?$/);
});

test('the old password can\'t be chosen again', async ({ page }) => {
  await mockSupabase(page, fresh());
  await page.goto(recoveryLink(worker));
  await page.getByLabel(/^New password/).fill(worker.password);
  await page.getByLabel('Confirm new password').fill(worker.password);
  await page.getByRole('button', { name: 'Save new password' }).click();
  await expect(page.getByRole('alert')).toHaveText('Choose a password different from your old one.');
});

test('an expired link, or no link at all, offers a new one instead of the form', async ({ page }) => {
  await mockSupabase(page, fresh());

  await page.goto('/reset-password#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired');
  await expect(page.getByRole('alert')).toHaveText('This reset link has expired or was already used.');
  await expect(page.getByLabel(/^New password/)).toHaveCount(0);

  await page.goto('/reset-password');
  await expect(page.getByRole('alert')).toHaveText('Open this page from the link in your password reset email.');
  await page.getByRole('link', { name: 'Send a new link' }).click();
  await expect(page).toHaveURL(/\/forgot-password\/?$/);
});

test('someone already logged in can\'t use the page to skip their current password', async ({ page }) => {
  await mockSupabase(page, fresh());
  await page.goto('/login');
  await logIn(page, worker.email, worker.password);
  await expect(page).toHaveURL(/\/my-jobs\/?$/);

  await page.goto('/reset-password');
  await expect(page.getByRole('alert')).toHaveText('Open this page from the link in your password reset email.');
  await expect(page.getByLabel(/^New password/)).toHaveCount(0);
});
