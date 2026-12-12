import type { Page, Route } from '@playwright/test';

// A stand-in for Supabase, so the critical flows can be tested in CI without a real
// database or real accounts. It answers the same URLs supabase-js calls:
//   POST /auth/v1/token   (log in)
//   POST /auth/v1/logout  (log out)
//   GET  /rest/v1/<table> (profiles, jobs, assignments)
// Routes match by path, so it works whatever PUBLIC_SUPABASE_URL the site was built with.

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
}

export interface MockData {
  users: MockUser[];
  jobs?: MockJob[];
  assignments?: MockAssignment[];
}

interface Credentials {
  email?: string;
  password?: string;
}

/** A date n days from today as "YYYY-MM-DD" in local time. */
export function daysFromNow(n: number): string {
  const d = new Date();
  d.setDate(d.getDate() + n);
  const pad = (v: number): string => String(v).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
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

/** Read a PostgREST filter like ?id=eq.123 */
function equalsFilter(url: URL, column: string): string | null {
  const value = url.searchParams.get(column);
  return value?.startsWith('eq.') ? value.slice(3) : null;
}

function userIdFromRequest(route: Route): string | null {
  const authorization = route.request().headers().authorization;
  const token = authorization?.replace(/^Bearer /, '').split('.')[1];
  if (!token) return null;

  try {
    const payload: unknown = JSON.parse(Buffer.from(token, 'base64url').toString('utf8'));
    if (typeof payload !== 'object' || payload === null || !('sub' in payload)) return null;
    return typeof payload.sub === 'string' ? payload.sub : null;
  } catch {
    return null;
  }
}

function searchTerms(url: URL): string[] {
  const expression = url.searchParams.get('or');
  if (!expression) return [];
  return expression.split(',').flatMap((filter) => {
    const marker = '.ilike.';
    const markerIndex = filter.indexOf(marker);
    if (markerIndex < 0) return [];
    const pattern = filter.slice(markerIndex + marker.length).replace(/^"/, '').replace(/"$/, '');
    return [pattern.slice(1, -1).toLowerCase()];
  });
}

export async function mockSupabase(page: Page, data: MockData): Promise<void> {
  const jobs = data.jobs ?? [];
  const assignments = data.assignments ?? [];

  await page.route('**/auth/v1/**', async (route: Route) => {
    const path = new URL(route.request().url()).pathname;

    if (path.endsWith('/token')) {
      const body: Credentials = route.request().postDataJSON() ?? {};
      const user = data.users.find((u) => u.email === body.email && u.password === body.password);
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
    const url = new URL(route.request().url());
    const table = url.pathname.split('/').pop();
    const wantsOne = (route.request().headers()['accept'] ?? '').includes('vnd.pgrst.object');
    const authenticatedId = userIdFromRequest(route);

    let rows: object[];
    if (table === 'profiles') {
      const id = equalsFilter(url, 'id');
      rows = data.users
        .filter((u) => id === null || u.id === id)
        .map(({ id: userId, name, role, is_active }) => ({ id: userId, name, role, is_active }));
    } else if (table === 'jobs') {
      const currentUser = data.users.find((user) => user.id === authenticatedId);
      let filteredJobs = jobs.filter((job) =>
        currentUser?.role === 'admin' || currentUser?.role === 'dispatcher'
          ? true
          : assignments.some((assignment) => assignment.job_id === job.id && assignment.user_id === authenticatedId),
      );
      const date = equalsFilter(url, 'date');
      const status = equalsFilter(url, 'status');
      const terms = searchTerms(url);
      if (date) filteredJobs = filteredJobs.filter((job) => job.date === date);
      if (status) filteredJobs = filteredJobs.filter((job) => job.status === status);
      if (terms.length) {
        const term = terms[0];
        filteredJobs = filteredJobs.filter((job) =>
          [job.title, job.client_name ?? '', job.address].some((value) => value.toLowerCase().includes(term)),
        );
      }

      filteredJobs.sort((a, b) =>
        a.date.localeCompare(b.date) || a.start_time.localeCompare(b.start_time),
      );
      const total = filteredJobs.length;
      const offset = Number(url.searchParams.get('offset') ?? 0);
      const limitValue = url.searchParams.get('limit');
      const limit = limitValue ? Number(limitValue) : total;
      filteredJobs = filteredJobs.slice(offset, offset + limit);
      rows = filteredJobs.map((job) => ({
        ...job,
        assignments: [{ count: assignments.filter((a) => a.job_id === job.id).length }]
      }));
      if ((route.request().method() === 'HEAD')) {
        await route.fulfill({
          status: 200,
          headers: {
            'content-range': `*/${total}`,
            'access-control-expose-headers': 'content-range',
          },
          body: '',
        });
        return;
      }
      if (!wantsOne) {
        const lastIndex = rows.length > 0 ? offset + rows.length - 1 : offset;
        await route.fulfill({
          json: rows,
          headers: {
            'content-range': rows.length ? `${offset}-${lastIndex}/${total}` : `*/${total}`,
            'access-control-expose-headers': 'content-range',
          },
        });
        return;
      }
    } else if (table === 'assignments') {
      const userId = equalsFilter(url, 'user_id');
      rows = assignments
        .filter((a) => userId === null || a.user_id === userId)
        .map((a) => ({ jobs: jobs.find((job) => job.id === a.job_id) ?? null }));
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
