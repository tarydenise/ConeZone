import { expect, test, type Page } from '@playwright/test';
import { daysFromNow, mockSupabase, type MockData, type MockJob, type MockUser } from './support/mockSupabase';
import { waitForPageReady } from './support/ready';

// F7: staffing a job and picking its job supervisor, with Supabase mocked.
// The database's own rules (counts, locking, who may change crews) are tested against Postgres separately.

const person = (n: number, name: string, role: MockUser['role'], is_active = true): MockUser => ({
  id: `00000000-0000-4000-8000-00000000000${n}`,
  email: `${name.split(' ')[0]?.toLowerCase()}@example.com`,
  password: `${n}-pass`,
  name,
  role,
  is_active
});

const dispatcher = person(1, 'Dana Dispatcher', 'dispatcher');
const sam = person(2, 'Sam Supervisor', 'supervisor');
const sue = person(3, 'Sue Supervisor', 'supervisor');
const wes = person(4, 'Wes Worker', 'field_worker');
const cam = person(5, 'Cam Crewmate', 'field_worker');
const users = [dispatcher, sam, sue, wes, cam];

const job = (id: number, title: string, workers_needed: number, status: MockJob['status'] = 'open'): MockJob => ({
  id, title, client_name: null, address: `${id}00 Main St`, workers_needed, notes: null, status,
  date: daysFromNow(id), start_time: '07:00:00', end_time: '15:00:00'
});

const data: MockData = {
  users,
  jobs: [job(1, 'Empty job', 2), job(2, 'Crewed job', 3), job(3, 'Done job', 2, 'completed')],
  assignments: [
    { job_id: 2, user_id: sam.id, is_job_supervisor: true },
    { job_id: 2, user_id: sue.id },
    { job_id: 2, user_id: wes.id },
    { job_id: 3, user_id: wes.id }
  ]
};

async function logIn(page: Page, user: MockUser): Promise<void> {
  await page.goto('/login');
  await waitForPageReady(page);
  await page.getByLabel('Email').fill(user.email);
  await page.getByLabel('Password').fill(user.password);
  await page.getByRole('button', { name: 'Log in' }).click();
  await expect(page).toHaveURL(/\/(jobs|my-jobs)\/?$/);
}

async function openJob(page: Page, id: number): Promise<void> {
  await page.goto(`/jobs/view?id=${id}`);
  await expect(page.getByRole('heading', { level: 2, name: /^Crew/ })).toBeVisible();
}

const crewHeading = (page: Page) => page.getByRole('heading', { level: 2, name: /^Crew/ });
const crewNames = (page: Page) => page.locator('.crew li > span:first-child');
const statusBadge = (page: Page) => page.locator('.top .badge');

test('a dispatcher staffs a job and picks its job supervisor (AC-1, AC-2)', async ({ page }) => {
  await mockSupabase(page, data);
  await logIn(page, dispatcher);
  await openJob(page, 1);
  await expect(crewHeading(page)).toHaveText('Crew (0 of 2)');
  await expect(page.getByText('No one assigned yet')).toBeVisible();

  await page.getByRole('button', { name: '+ Assign' }).click();
  const dialog = page.getByRole('dialog', { name: 'Assign workers' });
  await dialog.getByLabel(/Cam Crewmate/).check();
  // Only ticked Supervisors can be picked as the job supervisor
  await expect(dialog.getByRole('group', { name: 'Job supervisor (optional)' })).toHaveCount(0);
  await dialog.getByRole('button', { name: 'Save' }).click();
  await expect(crewHeading(page)).toHaveText('Crew (1 of 2)');
  await expect(statusBadge(page)).toHaveText('Open');

  await page.getByRole('button', { name: '+ Assign' }).click();
  await dialog.getByLabel(/Sue Supervisor/).check();
  const supervisorGroup = dialog.getByRole('group', { name: 'Job supervisor (optional)' });
  await expect(supervisorGroup.getByRole('radio')).toHaveCount(2); // "keep" and Sue
  await supervisorGroup.getByLabel('Sue Supervisor').check();
  await dialog.getByRole('button', { name: 'Save' }).click();

  await expect(crewHeading(page)).toHaveText('Crew (2 of 2)');
  await expect(statusBadge(page)).toHaveText('Staffed');
  // The job supervisor is listed first, and labeled
  await expect(crewNames(page).first()).toContainText('Sue Supervisor');
  await expect(crewNames(page).first()).toContainText('Job supervisor');
});

test('picking a new job supervisor clears the old one, and only Supervisors can be picked (AC-6, AC-7)', async ({ page }) => {
  await mockSupabase(page, data);
  await logIn(page, dispatcher);
  await openJob(page, 2);

  await expect(crewNames(page).first()).toContainText('Sam Supervisor');
  await expect(page.getByRole('button', { name: 'Make Wes Worker job supervisor' })).toHaveCount(0);

  await page.getByRole('button', { name: 'Make Sue Supervisor job supervisor' }).click();
  await expect(crewNames(page).first()).toContainText('Sue Supervisor');
  await expect(page.locator('.crew .job-sup')).toHaveCount(1);

  await page.getByRole('button', { name: 'Clear Sue Supervisor as job supervisor' }).click();
  await expect(page.locator('.crew .job-sup')).toHaveCount(0);
});

test('removing a crew member updates the count and status (AC-3)', async ({ page }) => {
  await mockSupabase(page, { ...data, jobs: [job(2, 'Crewed job', 3, 'staffed')] });
  await logIn(page, dispatcher);
  await openJob(page, 2);
  await expect(statusBadge(page)).toHaveText('Staffed');

  await page.getByRole('button', { name: 'Remove Wes Worker' }).click();
  await expect(crewHeading(page)).toHaveText('Crew (2 of 3)');
  await expect(statusBadge(page)).toHaveText('Open');
});

test('crew members see the job supervisor but cannot change the crew (AC-9)', async ({ page }) => {
  await mockSupabase(page, data);
  await logIn(page, wes);
  await openJob(page, 2);

  await expect(crewNames(page).first()).toContainText('Sam Supervisor');
  await expect(crewNames(page).first()).toContainText('Job supervisor');
  await expect(page.getByRole('button', { name: '+ Assign' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: /^(Remove|Make|Clear) / })).toHaveCount(0);
});

test('My Jobs tells the job supervisor which jobs they run', async ({ page }) => {
  await mockSupabase(page, data);
  await logIn(page, sam);
  await page.goto('/my-jobs');
  await expect(page.locator('.job', { hasText: 'Crewed job' })).toContainText('You are the job supervisor');
});

test('a finished job\'s crew cannot be changed (AC-10)', async ({ page }) => {
  await mockSupabase(page, data);
  await logIn(page, dispatcher);
  await openJob(page, 3);
  await expect(page.getByRole('button', { name: '+ Assign' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: /^Remove / })).toHaveCount(0);
});
