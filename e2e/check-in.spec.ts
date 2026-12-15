import { expect, test, type Page } from '@playwright/test';
import {
  daysFromNow,
  minutesAgo,
  mockSupabase,
  startingIn,
  type MockData,
  type MockJob,
  type MockUser
} from './support/mockSupabase';
import { waitForPageReady } from './support/ready';

// F10: check-in and check-out, with Supabase mocked.
// The database's own rules (time window, overnight jobs, server time, who sees whose times)
// are tested against Postgres separately.

const person = (n: number, name: string, role: MockUser['role']): MockUser => ({
  id: `00000000-0000-4000-8000-00000000000${n}`,
  email: `${name.split(' ')[0]?.toLowerCase()}@example.com`,
  password: `${n}-pass`,
  name,
  role,
  is_active: true
});

const dispatcher = person(1, 'Dana Dispatcher', 'dispatcher');
const supervisor = person(2, 'Sam Supervisor', 'supervisor');
const worker = person(3, 'Wes Worker', 'field_worker');
const crewmate = person(4, 'Cam Crewmate', 'field_worker');
const users = [dispatcher, supervisor, worker, crewmate];

const job = (id: number, title: string, when: Pick<MockJob, 'date' | 'start_time' | 'end_time'>,
  status: MockJob['status'] = 'staffed'): MockJob => ({
  id, title, client_name: null, address: `${id}00 Main St`, workers_needed: 3, notes: null, status, ...when
});

const data: MockData = {
  users,
  jobs: [
    job(1, 'Starts soon', startingIn(30)),
    job(2, 'Starts later', startingIn(180)),
    job(3, 'Already over', startingIn(-600, 8)),
    job(4, 'Called off', startingIn(30), 'cancelled'),
    job(5, 'Running now', startingIn(-60)),
    job(6, 'Next week', { date: daysFromNow(7), start_time: '07:00:00', end_time: '15:00:00' })
  ],
  assignments: [
    { job_id: 1, user_id: worker.id },
    { job_id: 1, user_id: crewmate.id, checked_in_at: minutesAgo(20) },
    { job_id: 1, user_id: supervisor.id, checked_in_at: minutesAgo(50), checked_out_at: minutesAgo(5) },
    { job_id: 2, user_id: worker.id },
    { job_id: 3, user_id: worker.id },
    { job_id: 4, user_id: worker.id },
    { job_id: 5, user_id: worker.id },
    { job_id: 6, user_id: worker.id }
  ]
};

const CLOCK = '\\d{1,2}:\\d{2} (AM|PM)';
const checkedIn = new RegExp(`^Checked in at ${CLOCK}$`);
const checkedOut = new RegExp(`^Checked out at ${CLOCK}$`);

async function logIn(page: Page, user: MockUser): Promise<void> {
  await page.goto('/login');
  await waitForPageReady(page);
  await page.getByLabel('Email').fill(user.email);
  await page.getByLabel('Password').fill(user.password);
  await page.getByRole('button', { name: 'Log in' }).click();
  await expect(page).toHaveURL(/\/(jobs|my-jobs)\/?$/);
}

async function logOut(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Log out' }).click();
  await expect(page).toHaveURL(/\/login\/?$/);
}

async function openJob(page: Page, id: number): Promise<void> {
  await page.goto(`/jobs/view?id=${id}`);
  await expect(page.getByRole('heading', { level: 2, name: /^Crew/ })).toBeVisible();
}

const checkInButton = (page: Page) => page.getByRole('button', { name: /^Check in to/ });
const checkOutButton = (page: Page) => page.getByRole('button', { name: /^Check out of/ });
const shownState = (page: Page) => page.locator('.check-in .state'); // the visible line, not the announcement
const crewRow = (page: Page, name: string) => page.locator('.crew li', { hasText: name });

test('a crew member checks in 30 minutes early and sees the time (AC-1)', async ({ page }) => {
  await mockSupabase(page, data);
  await logIn(page, worker);
  await openJob(page, 1);

  const button = checkInButton(page);
  await expect(button).toHaveText('Check in');
  const box = await button.boundingBox();
  expect(box?.height ?? 0).toBeGreaterThanOrEqual(52); // large enough to tap

  await button.click();
  await expect(shownState(page)).toHaveText(checkedIn);
  await expect(page.getByRole('status').filter({ hasText: 'Checked in at' })).toHaveCount(1); // announced
  await expect(checkInButton(page)).toHaveCount(0);
  await expect(checkOutButton(page)).toBeVisible();
});

test('check-in is refused 3 hours early and after the job ends (AC-4, AC-6)', async ({ page }) => {
  await mockSupabase(page, data);
  await logIn(page, worker);

  await openJob(page, 2);
  await checkInButton(page).click();
  await expect(page.getByRole('alert')).toHaveText('Check-in opens 1 hour before the start.');
  await expect(checkInButton(page)).toBeVisible(); // nothing recorded

  await openJob(page, 3);
  await checkInButton(page).click();
  await expect(page.getByRole('alert')).toHaveText('This job has ended.');
});

test('a cancelled job offers no check-in (AC-7)', async ({ page }) => {
  await mockSupabase(page, data);
  await logIn(page, worker);
  await openJob(page, 4);
  await expect(checkInButton(page)).toHaveCount(0);
});

test('a quick double tap records one check-in (AC-8)', async ({ page }) => {
  await mockSupabase(page, data);
  await logIn(page, worker);
  await openJob(page, 1);
  await checkInButton(page).dblclick();
  await expect(shownState(page)).toHaveText(checkedIn);
  await expect(page.getByRole('alert')).toHaveCount(0);
});

test('check out asks first, then records the time (AC-9)', async ({ page }) => {
  await mockSupabase(page, data);
  await logIn(page, worker);
  await openJob(page, 1);
  await checkInButton(page).click();

  await checkOutButton(page).click();
  const dialog = page.getByRole('dialog', { name: 'Check out now?' });
  await expect(dialog).toBeVisible();
  await dialog.getByRole('button', { name: 'Keep it' }).click();
  await expect(checkOutButton(page)).toBeVisible(); // still checked in

  await checkOutButton(page).click();
  await dialog.getByRole('button', { name: 'Check out' }).click();
  await expect(shownState(page)).toHaveText(checkedOut);
  await expect(checkOutButton(page)).toHaveCount(0);
});

test('a Dispatcher does not check in, and sees everyone\'s status (AC-3, AC-11)', async ({ page }) => {
  await mockSupabase(page, data);
  await logIn(page, dispatcher);
  await openJob(page, 1);

  await expect(checkInButton(page)).toHaveCount(0);
  await expect(page.getByText('2 of 3 checked in')).toBeVisible();
  await expect(crewRow(page, 'Wes Worker')).toContainText('Not yet');
  await expect(crewRow(page, 'Cam Crewmate')).toContainText(new RegExp(`In ${CLOCK}`));
  await expect(crewRow(page, 'Sam Supervisor')).toContainText(new RegExp(`In ${CLOCK}, out ${CLOCK}`));
});

test('a Supervisor on the job sees everyone\'s status (AC-11)', async ({ page }) => {
  await mockSupabase(page, data);
  await logIn(page, supervisor);
  await openJob(page, 1);
  await expect(page.getByText('2 of 3 checked in')).toBeVisible();
  await expect(crewRow(page, 'Cam Crewmate')).toContainText(new RegExp(`In ${CLOCK}`));
  await expect(crewRow(page, 'Wes Worker')).toContainText('Not yet');
});

test('a Field Worker sees only their own status, not the crew\'s (AC-12)', async ({ page }) => {
  await mockSupabase(page, data);
  await logIn(page, crewmate);
  await openJob(page, 1);

  await expect(shownState(page)).toHaveText(checkedIn);
  await expect(page.locator('.check-status')).toHaveCount(0);
  await expect(page.getByText(/checked in$/)).toHaveCount(0);
  await expect(crewRow(page, 'Sam Supervisor')).not.toContainText('In ');
});

test('My Jobs puts Check in on today\'s jobs, and the office sees it (AC-1, AC-11)', async ({ page }) => {
  await mockSupabase(page, data);
  await logIn(page, worker);
  await expect(page.getByRole('heading', { name: 'Today' })).toBeVisible();

  await expect(page.getByRole('button', { name: 'Check in to Next week' })).toHaveCount(0); // not today
  await page.getByRole('button', { name: 'Check in to Running now' }).click();
  await expect(page.locator('li', { hasText: 'Running now' }).locator('.state')).toHaveText(checkedIn);

  await logOut(page);
  await logIn(page, dispatcher);
  await openJob(page, 5);
  await expect(crewRow(page, 'Wes Worker')).toContainText(new RegExp(`In ${CLOCK}`));
});
