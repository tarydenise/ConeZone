import { expect, test, type Page } from '@playwright/test';
import { daysFromNow, mockSupabase, type MockData, type MockUser } from './support/mockSupabase';
import { waitForPageReady } from './support/ready';

// The critical login flows, with Supabase mocked (see support/mockSupabase.ts).

const dispatcher: MockUser = {
  id: '00000000-0000-4000-8000-000000000001',
  email: 'dispatch@example.com',
  password: 'dispatch-pass',
  name: 'Dana Dispatcher',
  role: 'dispatcher',
  is_active: true
};

const worker: MockUser = {
  id: '00000000-0000-4000-8000-000000000002',
  email: 'worker@example.com',
  password: 'worker-pass',
  name: 'Wes Worker',
  role: 'field_worker',
  is_active: true
};

const retired: MockUser = {
  id: '00000000-0000-4000-8000-000000000003',
  email: 'retired@example.com',
  password: 'retired-pass',
  name: 'Rae Retired',
  role: 'field_worker',
  is_active: false
};

const data: MockData = {
  users: [dispatcher, worker, retired],
  jobs: [
    {
      id: 1,
      title: 'Lane closure on Main St',
      client_name: 'City of Rexburg',
      address: '123 Main St',
      date: daysFromNow(2),
      start_time: '07:00:00',
      end_time: '15:00:00',
      workers_needed: 2,
      notes: null,
      status: 'staffed'
    },
    {
      id: 2,
      title: 'Night paving on 2nd Ave',
      client_name: null,
      address: '400 2nd Ave',
      date: daysFromNow(5),
      start_time: '21:00:00',
      end_time: '05:00:00',
      workers_needed: 3,
      notes: null,
      status: 'open'
    }
  ],
  assignments: [{ job_id: 1, user_id: worker.id }]
};

async function logIn(page: Page, user: Pick<MockUser, 'email' | 'password'>): Promise<void> {
  await waitForPageReady(page);
  await page.getByLabel('Email').fill(user.email);
  await page.getByLabel('Password').fill(user.password);
  await page.getByRole('button', { name: 'Log in' }).click();
}

test.beforeEach(async ({ page }) => {
  await mockSupabase(page, data);
});

test('a wrong password shows one message that does not reveal which field was wrong', async ({ page }) => {
  await page.goto('/login');
  await logIn(page, { email: dispatcher.email, password: 'wrong-password' });
  await expect(page.getByRole('alert')).toHaveText('Email or password is incorrect.');
  await expect(page).toHaveURL(/\/login/);
});

test('a dispatcher logs in and lands on the Jobs board', async ({ page }) => {
  await page.goto('/login');
  await logIn(page, dispatcher);

  await expect(page).toHaveURL(/\/jobs\/?$/);
  await expect(page.getByRole('heading', { name: 'Jobs' })).toBeVisible();
  await expect(page.getByText('Lane closure on Main St')).toBeVisible();
  await expect(page.getByText('Night paving on 2nd Ave')).toBeVisible();
  await expect(page.getByText('Dana Dispatcher')).toBeVisible();
});

test('a field worker logs in and sees only their own jobs', async ({ page }) => {
  await page.goto('/login');
  await logIn(page, worker);

  await expect(page).toHaveURL(/\/my-jobs\/?$/);
  await expect(page.getByRole('heading', { name: 'My Jobs' })).toBeVisible();
  await expect(page.getByText('Lane closure on Main St')).toBeVisible();
  await expect(page.getByText('Night paving on 2nd Ave')).toHaveCount(0);
});

test('a deactivated account is refused and logged back out', async ({ page }) => {
  await page.goto('/login');
  await logIn(page, retired);
  await expect(page.getByRole('alert')).toHaveText('This account is inactive. Contact an administrator.');
  await expect(page).toHaveURL(/\/login/);
});

test('after logging in, people return to the page they asked for', async ({ page }) => {
  await page.goto('/my-jobs');
  await expect(page).toHaveURL(/\/login\?redirectTo=%2Fmy-jobs/);

  await logIn(page, worker);
  await expect(page).toHaveURL(/\/my-jobs\/?$/);
});

test('a redirect to another site is ignored', async ({ page, baseURL }) => {
  await page.goto('/login?redirectTo=//evil.example.com/steal');
  await logIn(page, dispatcher);

  await expect(page).toHaveURL(/\/jobs\/?$/);
  expect(new URL(page.url()).origin).toBe(new URL(baseURL ?? '').origin);
});

test('logging out returns to Log in, and protected pages are closed again', async ({ page }) => {
  await page.goto('/login');
  await logIn(page, dispatcher);
  await expect(page.getByRole('heading', { name: 'Jobs' })).toBeVisible();

  await page.getByRole('button', { name: 'Log out' }).click();
  await expect(page).toHaveURL(/\/login\/?$/);

  await page.goto('/jobs');
  await expect(page).toHaveURL(/\/login\?redirectTo=%2Fjobs/);
});
