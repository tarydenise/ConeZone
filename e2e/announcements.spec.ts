import { expect, test, type Page } from '@playwright/test';
import { minutesAgo, mockSupabase, type MockData, type MockMessage, type MockUser } from './support/mockSupabase';
import { waitForPageReady } from './support/ready';

// F11: company announcements, with Supabase mocked (see support/mockSupabase.ts).
// The database's own rules (who may post and delete) are tested against Postgres separately.

const dispatcher: MockUser = {
  id: '00000000-0000-4000-8000-000000000001',
  email: 'dispatch@example.com',
  password: 'dispatch-pass',
  name: 'Dana Dispatcher',
  role: 'dispatcher',
  is_active: true
};
const admin: MockUser = {
  id: '00000000-0000-4000-8000-000000000002',
  email: 'admin@example.com',
  password: 'admin-pass',
  name: 'Alex Admin',
  role: 'admin',
  is_active: true
};
const supervisor: MockUser = {
  id: '00000000-0000-4000-8000-000000000003',
  email: 'super@example.com',
  password: 'super-pass',
  name: 'Sam Supervisor',
  role: 'supervisor',
  is_active: true
};
const worker: MockUser = {
  id: '00000000-0000-4000-8000-000000000004',
  email: 'worker@example.com',
  password: 'worker-pass',
  name: 'Wes Worker',
  role: 'field_worker',
  is_active: true
};
const users = [dispatcher, admin, supervisor, worker];

const announcement = (id: number, body: string, minutes: number, author: MockUser = dispatcher): MockMessage => ({
  id,
  job_id: null,
  author_id: author.id,
  body,
  created_at: minutesAgo(minutes)
});

const three: MockData = {
  users,
  messages: [
    announcement(1, 'New high-visibility vests are at the office.', 60 * 48, admin),
    announcement(2, 'Safety meeting Friday at 6:30 AM.', 60 * 24),
    announcement(3, 'Road work season starts Monday.', 30)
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

async function openAnnouncements(page: Page): Promise<void> {
  await page.goto('/announcements');
  await expect(page.getByRole('heading', { name: 'Announcements' })).toBeVisible();
}

const cards = (page: Page) => page.locator('main ul > li');

test('everyone reads all announcements, newest first, with author and time (AC-1)', async ({ page }) => {
  await mockSupabase(page, three);
  await logIn(page, worker);
  await page.getByRole('link', { name: 'Announcements' }).click(); // in the menu for every role
  await expect(page).toHaveURL(/\/announcements\/?$/);

  await expect(cards(page)).toHaveCount(3);
  await expect(cards(page).nth(0)).toContainText('Road work season starts Monday.');
  await expect(cards(page).nth(0)).toContainText('Dana Dispatcher (Dispatcher)');
  await expect(cards(page).nth(1)).toContainText('Safety meeting Friday at 6:30 AM.');
  await expect(cards(page).nth(2)).toContainText('Alex Admin (Admin)');
  await expect(cards(page).nth(0).locator('time')).toHaveText(/\d{1,2}:\d{2} (AM|PM)/);
});

for (const user of [worker, supervisor]) {
  test(`a ${user.role.replace('_', ' ')} sees no post box or Delete buttons (AC-5)`, async ({ page }) => {
    await mockSupabase(page, three);
    await logIn(page, user);
    await openAnnouncements(page);

    await expect(cards(page)).toHaveCount(3);
    await expect(page.getByLabel('New announcement')).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Post' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: /^Delete/ })).toHaveCount(0);
  });
}

test('a dispatcher posts, and it is at the top for everyone (AC-2)', async ({ page }) => {
  await mockSupabase(page, three);
  await logIn(page, dispatcher);
  await openAnnouncements(page);

  await page.getByLabel('New announcement').fill('  Safety meeting Friday  ');
  await page.getByRole('button', { name: 'Post' }).click();
  await expect(cards(page)).toHaveCount(4);
  await expect(cards(page).nth(0)).toContainText('Safety meeting Friday');
  await expect(page.getByLabel('New announcement')).toHaveValue('');

  await logOut(page);
  await logIn(page, worker);
  await openAnnouncements(page);
  await expect(cards(page)).toHaveCount(4);
  await expect(cards(page).nth(0)).toContainText('Safety meeting Friday');
  await expect(cards(page).nth(0)).toContainText('Dana Dispatcher (Dispatcher)');
});

test('empty and spaces-only announcements are rejected (AC-3)', async ({ page }) => {
  await mockSupabase(page, three);
  await logIn(page, dispatcher);
  await openAnnouncements(page);

  await page.getByRole('button', { name: 'Post' }).click();
  await expect(page.getByRole('alert')).toHaveText('Write something first.');

  await page.getByLabel('New announcement').fill('   \n   ');
  await page.getByRole('button', { name: 'Post' }).click();
  await expect(page.getByRole('alert')).toHaveText('Write something first.');
  await expect(cards(page)).toHaveCount(3);
});

test('more than 2000 characters is rejected with a length message, and the text is kept (AC-4)', async ({ page }) => {
  await mockSupabase(page, three);
  await logIn(page, dispatcher);
  await openAnnouncements(page);

  const tooLong = 'x'.repeat(2001);
  await page.getByLabel('New announcement').fill(tooLong);
  await page.getByRole('button', { name: 'Post' }).click();
  await expect(page.getByRole('alert')).toContainText('2000 characters or fewer');
  await expect(page.getByLabel('New announcement')).toHaveValue(tooLong);
  await expect(cards(page)).toHaveCount(3);
});

test('delete asks first: cancel keeps it, confirm removes it for everyone (AC-7)', async ({ page }) => {
  await mockSupabase(page, three);
  await logIn(page, admin);
  await openAnnouncements(page);

  const first = cards(page).nth(0);
  await first.getByRole('button', { name: /^Delete/ }).click();
  const dialog = page.getByRole('dialog', { name: 'Delete this announcement?' });
  await expect(dialog).toBeVisible();
  await dialog.getByRole('button', { name: 'Keep it' }).click();
  await expect(dialog).toBeHidden();
  await expect(cards(page)).toHaveCount(3);

  await first.getByRole('button', { name: /^Delete/ }).click();
  await dialog.getByRole('button', { name: 'Delete announcement' }).click();
  await expect(dialog).toBeHidden();
  await expect(cards(page)).toHaveCount(2);
  await expect(page.getByText('Road work season starts Monday.')).toHaveCount(0);

  await page.reload(); // gone from the "database" too, not just the screen
  await expect(cards(page)).toHaveCount(2);
});

test('text that looks like code shows as plain text and never runs (AC-10)', async ({ page }) => {
  await mockSupabase(page, three);
  await logIn(page, dispatcher);
  await openAnnouncements(page);

  const markup = '<script>window.hacked = true</script><b>bold?</b>';
  await page.getByLabel('New announcement').fill(markup);
  await page.getByRole('button', { name: 'Post' }).click();

  await expect(cards(page).nth(0).locator('.body')).toHaveText(markup);
  await expect(cards(page).nth(0).locator('b')).toHaveCount(0);
  expect(await page.evaluate(() => (window as unknown as { hacked?: boolean }).hacked)).toBeUndefined();
});

test('with no announcements, the page says so (AC-11)', async ({ page }) => {
  await mockSupabase(page, { users });
  await logIn(page, worker);
  await openAnnouncements(page);
  await expect(page.getByText('No announcements.')).toBeVisible();
});

test('the latest 50 show first, and Load more shows the rest (AC-12)', async ({ page }) => {
  const sixty = Array.from({ length: 60 }, (_, i) => announcement(i + 1, `Notice number ${i + 1}`, 60 - i));
  await mockSupabase(page, { users, messages: sixty });
  await logIn(page, worker);
  await openAnnouncements(page);

  await expect(cards(page)).toHaveCount(50);
  await expect(cards(page).nth(0)).toContainText('Notice number 60');
  await page.getByRole('button', { name: 'Load more' }).click();
  await expect(cards(page)).toHaveCount(60);
  await expect(cards(page).nth(59)).toContainText('Notice number 1');
  await expect(page.getByRole('button', { name: 'Load more' })).toHaveCount(0);
});
