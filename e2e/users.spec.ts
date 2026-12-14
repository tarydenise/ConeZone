import { expect, test, type Page } from '@playwright/test';
import { mockSupabase, type MockData, type MockUser } from './support/mockSupabase';
import { waitForPageReady } from './support/ready';

// F3: Admin user management, with Supabase mocked (see support/mockSupabase.ts).
// The real rules (Admin only, not yourself, last Admin) live in the database functions.

const admin: MockUser = {
  id: '00000000-0000-4000-8000-000000000002',
  email: 'admin@example.com',
  password: 'admin-pass',
  name: 'Alex Admin',
  role: 'admin',
  is_active: true
};
const dispatcher: MockUser = {
  id: '00000000-0000-4000-8000-000000000001',
  email: 'dispatch@example.com',
  password: 'dispatch-pass',
  name: 'Dana Dispatcher',
  role: 'dispatcher',
  is_active: true
};
const lee: MockUser = {
  id: '00000000-0000-4000-8000-000000000004',
  email: 'lee@example.com',
  password: 'lee-pass',
  name: 'Lee Tran',
  role: 'field_worker',
  is_active: true
};
const sam: MockUser = {
  id: '00000000-0000-4000-8000-000000000003',
  email: 'sam.lee@example.com',
  password: 'sam-pass',
  name: 'Sam Supervisor',
  role: 'supervisor',
  is_active: true
};
const data: MockData = { users: [admin, dispatcher, lee, sam] };

async function logIn(page: Page, user: MockUser): Promise<void> {
  await page.goto('/login');
  await waitForPageReady(page);
  await page.getByLabel('Email').fill(user.email);
  await page.getByLabel('Password').fill(user.password);
  await page.getByRole('button', { name: 'Log in' }).click();
  await expect(page).toHaveURL(/\/(jobs|my-jobs)\/?$/);
}

async function openUsers(page: Page): Promise<void> {
  await page.goto('/users');
  await expect(page.getByRole('heading', { name: 'Users' })).toBeVisible();
}

test('Admin changes a role and the row updates in place (AC-1)', async ({ page }) => {
  await mockSupabase(page, data);
  await logIn(page, admin);
  await openUsers(page);

  await page.getByLabel('Role for Lee Tran').selectOption('supervisor');
  await expect(page.getByRole('status')).toHaveText('Lee Tran is now Supervisor.');
  await expect(page.getByLabel('Role for Lee Tran')).toHaveValue('supervisor');
});

test("Admin can't change their own role or deactivate themselves (AC-2)", async ({ page }) => {
  await mockSupabase(page, data);
  await logIn(page, admin);
  await openUsers(page);

  await expect(page.getByLabel('Role for Alex Admin')).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Deactivate Alex Admin' })).toBeDisabled();
});

test('Admin deactivates after confirming, then reactivates (AC-4, AC-5)', async ({ page }) => {
  await mockSupabase(page, data);
  await logIn(page, admin);
  await openUsers(page);

  await page.getByRole('button', { name: 'Deactivate Lee Tran' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toContainText('Deactivate Lee Tran?');
  await dialog.getByRole('button', { name: 'Deactivate' }).click();
  await expect(dialog).toBeHidden();

  const row = page.getByRole('row', { name: /Lee Tran/ });
  await expect(row).toContainText('Inactive');
  await row.getByRole('button', { name: 'Reactivate Lee Tran' }).click();
  await expect(row).toContainText('Active');
  await expect(row.getByRole('button', { name: 'Deactivate Lee Tran' })).toBeVisible();
});

test('search and role filter, then the empty state (AC-8, AC-10)', async ({ page }) => {
  await mockSupabase(page, data);
  await logIn(page, admin);
  await openUsers(page);

  await page.getByLabel('Search').fill('lee');
  await page.getByRole('button', { name: 'Search' }).click();
  await expect(page.getByRole('row')).toHaveCount(3); // header + Lee Tran + Sam (email contains lee)

  await page.getByRole('combobox', { name: 'Role', exact: true }).selectOption('supervisor');
  await expect(page.getByRole('row')).toHaveCount(2);
  await expect(page.getByRole('row', { name: /Sam Supervisor/ })).toBeVisible();

  await page.getByLabel('Search').fill('nobody');
  await page.getByRole('button', { name: 'Search' }).click();
  await expect(page.getByText('No users match your search')).toBeVisible();
  await page.getByRole('button', { name: 'Clear filters' }).click();
  await expect(page.getByRole('row')).toHaveCount(5);
});

test('Dispatchers see Access denied on the Users page (FR-8)', async ({ page }) => {
  await mockSupabase(page, data);
  await logIn(page, dispatcher);
  await expect(page.getByRole('link', { name: 'Users' })).toHaveCount(0);
  await page.goto('/users');
  await expect(page.getByRole('heading', { name: 'Access denied' })).toBeVisible();
});
