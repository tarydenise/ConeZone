import { expect, test, type Page } from '@playwright/test';
import {
  daysFromNow,
  minutesAgo,
  mockSupabase,
  type MockData,
  type MockJob,
  type MockMessage,
  type MockUser
} from './support/mockSupabase';
import { waitForPageReady } from './support/ready';

// F9: job message threads on the Job Detail page, with Supabase mocked.
// The database's own rules (crew only, author edits, Admin deletes) are tested against Postgres separately.

const person = (n: number, name: string, role: MockUser['role'], is_active = true): MockUser => ({
  id: `00000000-0000-4000-8000-00000000000${n}`,
  email: `${name.split(' ')[0]?.toLowerCase()}@example.com`,
  password: `${n}-pass`,
  name,
  role,
  is_active
});

const dispatcher = person(1, 'Dana Dispatcher', 'dispatcher');
const admin = person(2, 'Alex Admin', 'admin');
const worker = person(3, 'Wes Worker', 'field_worker');
const crewmate = person(4, 'Cam Crewmate', 'field_worker');
const outsider = person(5, 'Olive Outsider', 'field_worker');
const retired = person(6, 'Rae Retired', 'field_worker', false);
const users = [dispatcher, admin, worker, crewmate, outsider, retired];

const job = (id: number, title: string, status: MockJob['status']): MockJob => ({
  id,
  title,
  client_name: null,
  address: `${id}00 Main St`,
  date: daysFromNow(2),
  start_time: '07:00:00',
  end_time: '15:00:00',
  workers_needed: 4,
  notes: null,
  status
});

const message = (id: number, jobId: number, author: MockUser, body: string, minutes: number): MockMessage => ({
  id,
  job_id: jobId,
  author_id: author.id,
  body,
  created_at: minutesAgo(minutes)
});

const data: MockData = {
  users,
  jobs: [job(1, 'Lane closure on Main St', 'staffed'), job(2, 'Cancelled shoulder work', 'cancelled')],
  assignments: [
    { job_id: 1, user_id: worker.id },
    { job_id: 1, user_id: crewmate.id },
    { job_id: 1, user_id: retired.id },
    { job_id: 2, user_id: worker.id }
  ],
  messages: [
    message(1, 1, crewmate, 'Gate code is 4412', 90),
    message(2, 1, retired, 'I can bring extra cones', 60),
    message(3, 1, dispatcher, 'Crew meets at 6:30', 30)
  ]
};

async function logOut(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Log out' }).click();
  await expect(page).toHaveURL(/\/login\/?$/); // let it finish before going anywhere else
}

async function logIn(page: Page, user: MockUser): Promise<void> {
  await page.goto('/login');
  await waitForPageReady(page);
  await page.getByLabel('Email').fill(user.email);
  await page.getByLabel('Password').fill(user.password);
  await page.getByRole('button', { name: 'Log in' }).click();
  await expect(page).toHaveURL(/\/(jobs|my-jobs)\/?$/);
}

const thread = (page: Page) => page.getByRole('region', { name: 'Messages' });
const items = (page: Page) => thread(page).getByRole('listitem');

async function openJob(page: Page, id: number): Promise<void> {
  await page.goto(`/jobs/view?id=${id}`);
  await expect(thread(page)).toBeVisible();
}

async function send(page: Page, text: string): Promise<void> {
  await thread(page).getByRole('textbox', { name: 'Message', exact: true }).fill(text);
  await thread(page).getByRole('button', { name: 'Send' }).click();
}

test('a crew member reads the thread oldest first, with authors and an inactive marker (AC-1)', async ({ page }) => {
  await mockSupabase(page, data);
  await logIn(page, worker);
  await openJob(page, 1);

  await expect(items(page)).toHaveCount(3);
  await expect(items(page).nth(0)).toContainText('Gate code is 4412');
  await expect(items(page).nth(0)).toContainText('Cam Crewmate');
  await expect(items(page).nth(1)).toContainText('Rae Retired (inactive)');
  await expect(page.locator('.crew')).toContainText('Rae Retired (inactive)'); // the crew list says it the same way
  await expect(items(page).nth(2)).toContainText('Crew meets at 6:30');
  await expect(items(page).nth(2)).toContainText('Dispatcher');
});

test('a sent message shows at once and for the rest of the crew (AC-2)', async ({ page }) => {
  await mockSupabase(page, data);
  await logIn(page, worker);
  await openJob(page, 1);

  await send(page, 'Running 10 minutes late');
  await expect(items(page)).toHaveCount(4);
  await expect(items(page).nth(3)).toContainText('Running 10 minutes late');
  await expect(thread(page).getByRole('textbox', { name: 'Message', exact: true })).toHaveValue('');

  await logOut(page);
  await logIn(page, crewmate);
  await openJob(page, 1);
  await expect(items(page).nth(3)).toContainText('Running 10 minutes late');
  await expect(items(page).nth(3)).toContainText('Wes Worker');
});

test('empty and too-long messages are rejected and nothing is added (AC-3, AC-4)', async ({ page }) => {
  await mockSupabase(page, data);
  await logIn(page, worker);
  await openJob(page, 1);

  await send(page, '   ');
  await expect(thread(page).getByRole('alert')).toHaveText('Write something first.');
  await send(page, 'x'.repeat(2001));
  await expect(thread(page).getByRole('alert')).toContainText('2000 characters or fewer');
  await expect(items(page)).toHaveCount(3);
});

test('a worker not on the crew cannot open the job or its thread (AC-5)', async ({ page }) => {
  await mockSupabase(page, data);
  await logIn(page, outsider);
  await page.goto('/jobs/view?id=1');
  await expect(page.getByRole('heading', { name: 'Not found' })).toBeVisible();
  await expect(page.getByText('Gate code is 4412')).toHaveCount(0);
});

test('a dispatcher who is not on the crew reads and posts (AC-6)', async ({ page }) => {
  await mockSupabase(page, data);
  await logIn(page, dispatcher);
  await openJob(page, 1);

  await expect(items(page)).toHaveCount(3);
  await send(page, 'Bring the arrow board');
  await expect(items(page).nth(3)).toContainText('Bring the arrow board');
});

test('the author edits their message and it is marked edited; others get no Edit (AC-7)', async ({ page }) => {
  await mockSupabase(page, data);
  await logIn(page, crewmate);
  await openJob(page, 1);

  await expect(items(page).nth(2).getByRole('button', { name: /^Edit/ })).toHaveCount(0); // the dispatcher's
  await items(page).nth(0).getByRole('button', { name: /^Edit/ }).click();
  await thread(page).getByLabel('Edit your message').fill('Gate code is 5523');
  await thread(page).getByRole('button', { name: 'Save' }).click();

  await expect(items(page).nth(0)).toContainText('Gate code is 5523');
  await expect(items(page).nth(0)).toContainText('(edited)');
  await page.reload();
  await expect(items(page).nth(0)).toContainText('Gate code is 5523');
  await expect(items(page).nth(0)).toContainText('(edited)');
});

test('the author deletes their message after confirming (AC-8)', async ({ page }) => {
  await mockSupabase(page, data);
  await logIn(page, crewmate);
  await openJob(page, 1);

  await items(page).nth(0).getByRole('button', { name: /^Delete/ }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Delete message' }).click();
  await expect(items(page)).toHaveCount(2);
  await page.reload();
  await expect(items(page)).toHaveCount(2);
  await expect(page.getByText('Gate code is 4412')).toHaveCount(0);
});

test('a dispatcher cannot delete other people\'s messages, an admin can (AC-9)', async ({ page }) => {
  await mockSupabase(page, data);
  await logIn(page, dispatcher);
  await openJob(page, 1);
  await expect(items(page).nth(0).getByRole('button', { name: /^Delete/ })).toHaveCount(0);
  await expect(items(page).nth(2).getByRole('button', { name: /^Delete/ })).toHaveCount(1); // their own

  await logOut(page);
  await logIn(page, admin);
  await openJob(page, 1);
  await items(page).nth(0).getByRole('button', { name: /^Delete/ }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Delete message' }).click();
  await expect(items(page)).toHaveCount(2);
});

test('markup in a message shows literally (AC-10)', async ({ page }) => {
  await mockSupabase(page, data);
  await logIn(page, worker);
  await openJob(page, 1);

  await send(page, '<b>hi</b><img src=x onerror="window.hacked=true">');
  await expect(items(page).nth(3).locator('.body')).toHaveText('<b>hi</b><img src=x onerror="window.hacked=true">');
  await expect(items(page).nth(3).locator('b, img')).toHaveCount(0);
  expect(await page.evaluate(() => (window as unknown as { hacked?: boolean }).hacked)).toBeUndefined();
});

test('an empty thread invites the first message, and a cancelled job still takes messages (AC-11, AC-13)', async ({ page }) => {
  await mockSupabase(page, data);
  await logIn(page, worker);
  await openJob(page, 2);

  await expect(thread(page).getByText('No messages yet. Start the conversation.')).toBeVisible();
  await send(page, 'Are we still needed?');
  await expect(items(page)).toHaveCount(1);
  await expect(items(page).nth(0)).toContainText('Are we still needed?');
});

test('the latest 50 load first, and Load earlier messages shows the rest (FR-12)', async ({ page }) => {
  const many = Array.from({ length: 55 }, (_, i) => message(i + 1, 1, crewmate, `Update ${i + 1}`, 120 - i));
  await mockSupabase(page, { ...data, messages: many });
  await logIn(page, worker);
  await openJob(page, 1);

  await expect(items(page)).toHaveCount(50);
  await expect(items(page).nth(0)).toContainText('Update 6');
  await expect(items(page).nth(49)).toContainText('Update 55');
  await thread(page).getByRole('button', { name: 'Load earlier messages' }).click();
  await expect(items(page)).toHaveCount(55);
  await expect(items(page).nth(0)).toContainText('Update 1');
  await expect(thread(page).getByRole('button', { name: 'Load earlier messages' })).toHaveCount(0);
});
