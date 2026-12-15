import { expect, test, type Page } from '@playwright/test';
import { daysFromNow, mockSupabase, type MockData, type MockJob, type MockUser } from './support/mockSupabase';

const dispatcher: MockUser = {
  id: '00000000-0000-4000-8000-000000000011',
  email: 'dispatch@example.com',
  password: 'dispatch-pass',
  name: 'Dana Dispatcher',
  role: 'dispatcher',
  is_active: true,
};

const worker: MockUser = {
  id: '00000000-0000-4000-8000-000000000012',
  email: 'worker@example.com',
  password: 'worker-pass',
  name: 'Wes Worker',
  role: 'field_worker',
  is_active: true,
};

const jobs: MockJob[] = [
  {
    id: 1,
    title: 'Main St Utility Work',
    client_name: 'City of Rexburg',
    address: '123 Main St',
    date: daysFromNow(2),
    start_time: '07:00:00',
    end_time: '15:00:00',
    workers_needed: 4,
    notes: null,
    status: 'open',
  },
  {
    id: 2,
    title: 'I-15 Night Paving',
    client_name: null,
    address: '400 2nd Ave',
    date: '2020-10-24',
    start_time: '21:00:00',
    end_time: '05:00:00',
    workers_needed: 3,
    notes: null,
    status: 'cancelled',
  },
  ...Array.from({ length: 38 }, (_, index): MockJob => ({
    id: index + 3,
    title: `Sample Job ${String(index + 1).padStart(2, '0')}`,
    client_name: null,
    address: `${index + 1} Example Rd`,
    date: daysFromNow(index + 4),
    start_time: '08:00:00',
    end_time: '16:00:00',
    workers_needed: 2,
    notes: null,
    status: 'staffed',
  })),
];

const data: MockData = {
  users: [dispatcher, worker],
  jobs,
  assignments: [
    { job_id: 2, user_id: worker.id },
    { job_id: 1, user_id: worker.id },
  ],
};

test.beforeEach(async ({ page }) => {
  await mockSupabase(page, data);
});

async function logInAsDispatcher(page: Page): Promise<void> {
  await page.goto('/login');
  await page.getByLabel('Email').fill(dispatcher.email);
  await page.getByLabel('Password').fill(dispatcher.password);
  await page.getByRole('button', { name: 'Log in' }).click();
  await expect(page).toHaveURL(/\/jobs\/?$/);
}

test('search, date, and status filters combine and survive a refresh', async ({ page }) => {
  await logInAsDispatcher(page);
  await page.getByLabel('Search jobs').fill('main st');
  await expect(page.getByRole('link', { name: 'Main St Utility Work' })).toBeVisible();
  await expect(page).toHaveURL(/search=main\+st/);
  await expect(page.getByRole('link', { name: 'I-15 Night Paving' })).toHaveCount(0);

  await page.getByLabel('Date', { exact: true }).fill(jobs[0].date);
  await page.getByRole('combobox', { name: 'Status' }).selectOption('open');
  await expect(page).toHaveURL(/search=main\+st/);
  await expect(page).toHaveURL(/status=open/);
  await expect(page.getByText('Needs 3 more')).toBeVisible();

  await page.reload();
  await expect(page.getByLabel('Search jobs')).toHaveValue('main st');
  await expect(page.getByLabel('Date', { exact: true })).toHaveValue(jobs[0].date);
  await expect(page.getByRole('combobox', { name: 'Status' })).toHaveValue('open');
  await expect(page.getByRole('link', { name: 'Main St Utility Work' })).toBeVisible();

  await page.getByLabel('Search jobs').fill('123 main');
  await expect(page).toHaveURL(/search=123\+main/);
  await expect(page.getByRole('link', { name: 'Main St Utility Work' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'I-15 Night Paving' })).toHaveCount(0);
});

test('shows a useful filtered empty state and clears filters', async ({ page }) => {
  await logInAsDispatcher(page);
  await page.getByLabel('Search jobs').fill('nothing matches this');
  await expect(page.getByText('No jobs found.')).toBeVisible();
  await page.getByRole('button', { name: 'Clear filters' }).click();
  await expect(page.getByRole('link', { name: 'Main St Utility Work' })).toBeVisible();
});

test('paginates 40 jobs and includes cancelled jobs with a text status', async ({ page }) => {
  await logInAsDispatcher(page);
  await expect(page.getByRole('link', { name: 'Main St Utility Work' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Sample Job 23' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Sample Job 24' })).toHaveCount(0);
  await expect(page.getByRole('row').nth(1)).toContainText('I-15 Night Paving');
  await expect(page.getByRole('row').nth(2)).toContainText('Main St Utility Work');
  await expect(
    page.getByRole('row').filter({ hasText: 'I-15 Night Paving' }).getByText('Cancelled'),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Next' }).click();
  await expect(page.getByRole('link', { name: 'Sample Job 24' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Sample Job 38' })).toBeVisible();
});

test('a field worker only sees assigned jobs, including past jobs', async ({ page }) => {
  await page.goto('/login');
  await page.getByLabel('Email').fill(worker.email);
  await page.getByLabel('Password').fill(worker.password);
  await page.getByRole('button', { name: 'Log in' }).click();
  await expect(page).toHaveURL(/\/my-jobs\/?$/);

  await page.goto('/jobs');
  await expect(page.getByRole('link', { name: 'I-15 Night Paving' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Main St Utility Work' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Sample Job 01' })).toHaveCount(0);
});
