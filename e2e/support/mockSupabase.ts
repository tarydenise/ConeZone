import type { Page, Route } from '@playwright/test';

// A stand-in for Supabase, so the critical flows can be tested in CI without a real
// database or real accounts. It answers the same URLs supabase-js calls:
//   POST /auth/v1/token   (log in)
//   POST /auth/v1/logout  (log out)
//   GET  /rest/v1/<table> (profiles, jobs, assignments, messages)
//   POST, PATCH, DELETE /rest/v1/messages
//   POST /rest/v1/rpc/list_announcements and /rest/v1/rpc/list_job_messages
//   POST /rest/v1/rpc/check_in, check_out, job_check_ins, my_check_ins
//   POST /rest/v1/rpc/list_users, set_user_role, set_user_active
// Routes match by path, so it works whatever PUBLIC_SUPABASE_URL the site was built with.
// The messages and check-in rules copy the database's (supabase/schema.sql), which are tested on their own.

export type Role = 'admin' | 'dispatcher' | 'supervisor' | 'field_worker';
export type JobStatus = 'open' | 'staffed' | 'in_progress' | 'completed' | 'cancelled';

export interface MockUser {
  id: string;
  email: string;
  password: string;
  name: string;
  role: Role;
  is_active: boolean;
}

export interface MockJob {
  id: number;
  title: string;
  client_name: string | null;
  address: string;
  date: string;
  start_time: string;
  end_time: string;
  workers_needed: number;
  notes: string | null;
  status: JobStatus;
}

export interface MockAssignment {
  job_id: number;
  user_id: string;
  checked_in_at?: string | null;
  checked_out_at?: string | null;
}

/** A job message (job_id set) or an announcement (job_id null). */
export interface MockMessage {
  id: number;
  job_id: number | null;
  author_id: string;
  body: string;
  created_at: string;
  edited_at?: string | null;
}

export interface MockData {
  users: MockUser[];
  jobs?: MockJob[];
  assignments?: MockAssignment[];
  messages?: MockMessage[];
}

interface Credentials {
  email?: string;
  password?: string;
}

interface UserArgs {
  p_role?: Role;
  p_search?: string;
  p_user_id?: string;
  p_is_active?: boolean;
}

interface PageArgs extends UserArgs {
  p_job_id?: number;
  p_before_created_at?: string;
  p_before_id?: number;
  p_limit?: number;
}

interface MessageInput {
  job_id?: number | null;
  body?: string;
  is_announcement?: boolean;
}

/** A date n days from today as "YYYY-MM-DD" in local time. */
export function daysFromNow(n: number): string {
  const d = new Date();
  d.setDate(d.getDate() + n);
  const pad = (v: number): string => String(v).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** A job's date and times (local), starting n minutes from now and lasting some hours. */
export function startingIn(minutes: number, hours = 8): Pick<MockJob, 'date' | 'start_time' | 'end_time'> {
  const start = new Date(Date.now() + minutes * 60_000);
  const end = new Date(start.getTime() + hours * 3_600_000);
  const pad = (v: number): string => String(v).padStart(2, '0');
  const date = `${start.getFullYear()}-${pad(start.getMonth() + 1)}-${pad(start.getDate())}`;
  const clock = (d: Date): string => `${pad(d.getHours())}:${pad(d.getMinutes())}:00`;
  return { date, start_time: clock(start), end_time: clock(end) };
}

/** Why a job can't be checked in to now, or null (the database's check_in_problem, in local time). */
function checkInProblem(job: MockJob): string | null {
  if (job.status === 'cancelled') return 'This job was cancelled';
  if (job.status === 'completed') return 'This job is completed';
  const [y = 0, mo = 1, d = 1] = job.date.split('-').map(Number);
  const at = (time: string, extraDays = 0): number => {
    const [h = 0, mi = 0] = time.split(':').map(Number);
    return new Date(y, mo - 1, d + extraDays, h, mi).getTime();
  };
  const start = at(job.start_time);
  const end = at(job.end_time, job.end_time < job.start_time ? 1 : 0);
  if (Date.now() < start - 3_600_000) return 'Check-in opens 1 hour before the start';
  if (Date.now() >= end) return 'This job has ended';
  return null;
}

/** A moment n minutes ago, as the database would send it. */
export function minutesAgo(n: number): string {
  return new Date(Date.now() - n * 60_000).toISOString();
}

function base64url(value: object): string {
  return Buffer.from(JSON.stringify(value)).toString('base64url');
}

/** A token shaped like Supabase's. Nothing checks its signature: the database is mocked too. */
function fakeAccessToken(user: MockUser, expiresAt: number): string {
  const header = base64url({ alg: 'HS256', typ: 'JWT' });
  const payload = base64url({
    sub: user.id,
    email: user.email,
    role: 'authenticated',
    aud: 'authenticated',
    iat: Math.floor(Date.now() / 1000),
    exp: expiresAt
  });
  return `${header}.${payload}.e2e-signature`;
}

function sessionFor(user: MockUser): Record<string, unknown> {
  const expiresAt = Math.floor(Date.now() / 1000) + 3600;
  return {
    access_token: fakeAccessToken(user, expiresAt),
    token_type: 'bearer',
    expires_in: 3600,
    expires_at: expiresAt,
    refresh_token: `refresh-${user.id}`,
    user: {
      id: user.id,
      aud: 'authenticated',
      role: 'authenticated',
      email: user.email,
      app_metadata: { provider: 'email', providers: ['email'] },
      user_metadata: { name: user.name },
      created_at: new Date().toISOString()
    }
  };
}

/** Who is asking: read from the access token's payload (the "sub" claim). */
function userIdFrom(route: Route): string | null {
  const auth = route.request().headers()['authorization'] ?? '';
  const payload = auth.replace(/^Bearer\s+/i, '').split('.')[1];
  if (!payload) return null;
  try {
    const claims: { sub?: unknown } = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    return typeof claims.sub === 'string' ? claims.sub : null;
  } catch {
    return null; // the publishable key, before logging in
  }
}

/** Read a PostgREST filter like ?id=eq.123 */
function equalsFilter(url: URL, column: string): string | null {
  const value = url.searchParams.get(column);
  return value?.startsWith('eq.') ? value.slice(3) : null;
}

/** Newest first, as the list functions return them. */
function newestFirst(a: MockMessage, b: MockMessage): number {
  return Date.parse(b.created_at) - Date.parse(a.created_at) || b.id - a.id;
}

/** Keep the page before the cursor, newest first, at most p_limit long. */
function pageOf(rows: MockMessage[], args: PageArgs): MockMessage[] {
  const before = args.p_before_created_at ? Date.parse(args.p_before_created_at) : null;
  return rows
    .filter((m) => {
      if (before === null) return true;
      const at = Date.parse(m.created_at);
      return at < before || (at === before && m.id < (args.p_before_id ?? Number.MAX_SAFE_INTEGER));
    })
    .sort(newestFirst)
    .slice(0, Math.min(Math.max(args.p_limit ?? 50, 1), 100));
}

export async function mockSupabase(page: Page, data: MockData): Promise<void> {
  // Copies, so one test's changes never reach another test
  const users = structuredClone(data.users);
  const jobs = structuredClone(data.jobs ?? []);
  const assignments = structuredClone(data.assignments ?? []);
  const messages = structuredClone(data.messages ?? []);
  let nextMessageId = Math.max(0, ...messages.map((m) => m.id)) + 1;
  let lastCreated = 0;

  const activeUser = (id: string | null): MockUser | undefined =>
    users.find((u) => u.id === id && u.is_active);
  const isOffice = (user: MockUser | undefined): boolean =>
    user?.role === 'admin' || user?.role === 'dispatcher';
  const isMember = (user: MockUser | undefined, jobId: number | null): boolean =>
    user !== undefined && assignments.some((a) => a.job_id === jobId && a.user_id === user.id);
  const canSeeJob = (user: MockUser | undefined, jobId: number | null): boolean =>
    isOffice(user) || isMember(user, jobId);

  /** A database-made time that always moves forward, even within one millisecond. */
  function now(): string {
    lastCreated = Math.max(Date.now(), lastCreated + 1);
    return new Date(lastCreated).toISOString();
  }

  await page.route('**/auth/v1/**', async (route: Route) => {
    const path = new URL(route.request().url()).pathname;

    if (path.endsWith('/token')) {
      const body: Credentials = route.request().postDataJSON() ?? {};
      const user = users.find((u) => u.email === body.email && u.password === body.password);
      if (!user) {
        await route.fulfill({
          status: 400,
          json: { code: 400, error_code: 'invalid_credentials', msg: 'Invalid login credentials' }
        });
        return;
      }
      await route.fulfill({ json: sessionFor(user) });
      return;
    }

    if (path.endsWith('/logout')) {
      await route.fulfill({ status: 204 });
      return;
    }

    await route.fulfill({ status: 404, json: { msg: `Not mocked: ${path}` } });
  });

  await page.route('**/rest/v1/**', async (route: Route) => {
    const request = route.request();
    const url = new URL(request.url());
    const parts = url.pathname.split('/');
    const table = parts.pop();
    const isRpc = parts.pop() === 'rpc';
    const method = request.method();
    const wantsOne = (request.headers()['accept'] ?? '').includes('vnd.pgrst.object');
    const me = activeUser(userIdFrom(route));

    const refuse = (status: number, code: string, message: string) =>
      route.fulfill({ status, json: { code, message, details: null, hint: null } });

    // ---------- Database functions ----------
    if (isRpc) {
      const args: PageArgs = request.postDataJSON() ?? {};
      if (table === 'list_announcements') {
        if (!me) return refuse(403, 'PT403', 'Log in to see announcements');
        const rows = pageOf(messages.filter((m) => m.job_id === null), args).map((m) => {
          const author = users.find((u) => u.id === m.author_id);
          return {
            id: m.id, body: m.body, created_at: m.created_at, author_id: m.author_id,
            author_name: author?.name ?? 'Unknown', author_role: author?.role ?? 'field_worker'
          };
        });
        return route.fulfill({ json: rows });
      }
      if (table === 'list_job_messages') {
        const jobId = args.p_job_id ?? null;
        if (!canSeeJob(me, jobId)) return refuse(404, 'PT404', 'Not found');
        const rows = pageOf(messages.filter((m) => m.job_id === jobId), args).map((m) => {
          const author = users.find((u) => u.id === m.author_id);
          return {
            id: m.id, body: m.body, created_at: m.created_at, edited_at: m.edited_at ?? null,
            author_id: m.author_id, author_name: author?.name ?? 'Unknown',
            author_role: author?.role ?? 'field_worker', author_is_active: author?.is_active ?? false
          };
        });
        return route.fulfill({ json: rows });
      }
      if (table === 'check_in' || table === 'check_out') {
        const jobId = args.p_job_id ?? null;
        const word = table === 'check_in' ? 'check in' : 'check out';
        if (me?.role !== 'field_worker' && me?.role !== 'supervisor') {
          return refuse(403, 'PT403', `Only Field Workers and Supervisors ${word}`);
        }
        const mine = assignments.find((a) => a.job_id === jobId && a.user_id === me.id);
        const job = jobs.find((j) => j.id === jobId);
        if (!mine || !job) return refuse(404, 'PT404', 'Not found');
        if (table === 'check_in') {
          if (mine.checked_in_at) return refuse(409, 'PT409', 'You are already checked in');
          const problem = checkInProblem(job);
          if (problem) return refuse(422, 'PT422', problem);
          mine.checked_in_at = now();
          return route.fulfill({ json: mine.checked_in_at });
        }
        if (!mine.checked_in_at) return refuse(409, 'PT409', 'You have not checked in');
        if (mine.checked_out_at) return refuse(409, 'PT409', 'You are already checked out');
        mine.checked_out_at = now();
        return route.fulfill({ json: mine.checked_out_at });
      }
      if (table === 'job_check_ins') {
        const jobId = args.p_job_id ?? null;
        if (!canSeeJob(me, jobId)) return refuse(404, 'PT404', 'Not found');
        const seesAll = isOffice(me) || me?.role === 'supervisor';
        const rows = assignments
          .filter((a) => a.job_id === jobId && (seesAll || a.user_id === me?.id))
          .map((a) => ({ user_id: a.user_id, checked_in_at: a.checked_in_at ?? null, checked_out_at: a.checked_out_at ?? null }));
        return route.fulfill({ json: rows });
      }
      if (table === 'my_check_ins') {
        const rows = assignments
          .filter((a) => me !== undefined && a.user_id === me.id)
          .map((a) => ({ job_id: a.job_id, checked_in_at: a.checked_in_at ?? null, checked_out_at: a.checked_out_at ?? null }));
        return route.fulfill({ json: rows });
      }
      if (table === 'list_users') {
        if (!isOffice(me)) return refuse(403, 'PT403', 'You do not have access to this action');
        const search = (args.p_search ?? '').trim().toLowerCase();
        const rows = users
          .filter((u) => !args.p_role || u.role === args.p_role)
          .filter((u) => u.name.toLowerCase().includes(search) || u.email.toLowerCase().includes(search))
          .sort((a, b) => a.name.toLowerCase().localeCompare(b.name.toLowerCase()))
          .map(({ id, name, email, role, is_active }) => ({ id, name, email, role, is_active }));
        return route.fulfill({ json: rows });
      }
      if (table === 'set_user_role' || table === 'set_user_active') {
        if (me?.role !== 'admin') return refuse(403, 'PT403', 'You do not have access to this action');
        const target = users.find((u) => u.id === args.p_user_id);
        if (args.p_user_id === me.id) {
          const what = table === 'set_user_role' ? 'change your own role' : 'deactivate your own account';
          return refuse(409, 'PT409', `You cannot ${what}`);
        }
        if (!target) return refuse(404, 'PT404', 'Not found');
        const activeAdmins = users.filter((u) => u.role === 'admin' && u.is_active).length;
        const losesAdmin = target.role === 'admin' && target.is_active &&
          (table === 'set_user_role' ? args.p_role !== 'admin' : args.p_is_active === false);
        if (losesAdmin && activeAdmins <= 1) return refuse(409, 'PT409', 'At least one active Admin is required');
        if (table === 'set_user_role' && args.p_role) target.role = args.p_role;
        if (table === 'set_user_active' && args.p_is_active !== undefined) target.is_active = args.p_is_active;
        return route.fulfill({ status: 204 });
      }
      return refuse(404, 'PGRST202', `Function not mocked: ${table}`);
    }

    // ---------- Changing messages (the same rules as the database's policies) ----------
    if (table === 'messages' && method !== 'GET') {
      const id = Number(equalsFilter(url, 'id'));
      const pick = (m: MockMessage) => ({ ...m, edited_at: m.edited_at ?? null, is_announcement: m.job_id === null });

      if (method === 'POST') {
        const raw: MessageInput | MessageInput[] = request.postDataJSON() ?? {};
        const input = Array.isArray(raw) ? (raw[0] ?? {}) : raw;
        const announcement = input.is_announcement === true;
        const jobId = input.job_id ?? null;
        const body = input.body ?? '';
        const allowed = announcement
          ? jobId === null && isOffice(me)
          : jobId !== null && canSeeJob(me, jobId);
        if (!me || !allowed) return refuse(403, '42501', 'new row violates row-level security policy');
        if (body.trim() === '' || body.length > 2000) {
          return refuse(400, '23514', 'new row violates check constraint "messages_body_check"');
        }
        const message: MockMessage = { id: nextMessageId++, job_id: jobId, author_id: me.id, body, created_at: now() };
        messages.push(message);
        return route.fulfill({ status: 201, json: wantsOne ? pick(message) : [pick(message)] });
      }

      const index = messages.findIndex((m) => m.id === id);
      const target = messages[index];

      if (method === 'PATCH') {
        const input: MessageInput = request.postDataJSON() ?? {};
        const body = input.body ?? '';
        const allowed = target !== undefined && target.job_id !== null && me?.id === target.author_id
          && canSeeJob(me, target.job_id);
        if (!allowed) return route.fulfill({ json: [] }); // RLS: no row matched
        if (body.trim() === '' || body.length > 2000) {
          return refuse(400, '23514', 'new row violates check constraint "messages_body_check"');
        }
        target.body = body;
        target.edited_at = now();
        return route.fulfill({ json: [pick(target)] });
      }

      if (method === 'DELETE') {
        const allowed = target !== undefined && (target.job_id === null
          ? isOffice(me)
          : me?.role === 'admin' || (me?.id === target.author_id && canSeeJob(me, target.job_id)));
        if (!allowed) return route.fulfill({ json: [] }); // RLS: no row matched
        messages.splice(index, 1);
        return route.fulfill({ json: [{ id: target.id }] });
      }

      return refuse(405, 'PGRST000', `Method not mocked: ${method}`);
    }

    // ---------- Reading tables ----------
    let rows: object[];
    if (table === 'profiles') {
      const id = equalsFilter(url, 'id');
      rows = users
        .filter((u) => id === null || u.id === id)
        .map(({ id: userId, name, role, is_active }) => ({ id: userId, name, role, is_active }));
    } else if (table === 'jobs') {
      const id = equalsFilter(url, 'id');
      rows = jobs
        .filter((job) => (id === null || job.id === Number(id)) && canSeeJob(me, job.id))
        .map((job) => ({
          ...job,
          assignments: [{ count: assignments.filter((a) => a.job_id === job.id).length }]
        }));
    } else if (table === 'assignments') {
      const userId = equalsFilter(url, 'user_id');
      const jobId = equalsFilter(url, 'job_id');
      if (jobId !== null) {
        // A job's crew, with each person's profile
        rows = assignments
          .filter((a) => a.job_id === Number(jobId) && canSeeJob(me, a.job_id))
          .map((a) => {
            const person = users.find((u) => u.id === a.user_id);
            return {
              id: assignments.indexOf(a) + 1,
              user_id: a.user_id,
              profiles: person ? { name: person.name, role: person.role, is_active: person.is_active } : null
            };
          });
      } else {
        rows = assignments
          .filter((a) => userId === null || a.user_id === userId)
          .map((a) => ({ jobs: jobs.find((job) => job.id === a.job_id) ?? null }));
      }
    } else {
      await route.fulfill({ status: 404, json: { message: `Table not mocked: ${table}` } });
      return;
    }

    if (wantsOne) {
      if (rows.length !== 1) {
        await route.fulfill({
          status: 406,
          json: { code: 'PGRST116', message: 'JSON object requested, multiple (or no) rows returned' }
        });
        return;
      }
      await route.fulfill({ json: rows[0] });
      return;
    }

    await route.fulfill({ json: rows });
  });
}
