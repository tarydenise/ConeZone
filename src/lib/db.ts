import type { Tables } from './database.types';
import type { Role } from './nav';
import type { JobStatus } from './jobStatus';

/** Copy of T where the fields listed in U get U's (narrower) types. */
export type Override<T, U extends Partial<Record<keyof T, unknown>>> = Omit<T, keyof U> & U;

// The database stores role and status as text with check rules,
// so the generated types say `string`. These narrow them to the real values.
export type ProfileRow = Override<Tables<'profiles'>, { role: Role }>;
export type JobRecord = Override<Tables<'jobs'>, { status: JobStatus }>;
export type AssignmentRow = Tables<'assignments'>;

/** Someone who can be picked for a crew. */
export type Person = Pick<ProfileRow, 'id' | 'name' | 'role'>;