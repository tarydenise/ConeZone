import type { Database, Tables } from './database.types';
import type { Role } from './nav';
import type { JobStatus } from './jobStatus';

/** Copy of T where the fields listed in U get U's (narrower) types. */
export type Override<T, U extends Partial<Record<keyof T, unknown>>> = Omit<T, keyof U> & U;

// The database stores role and status as text with check rules,
// so the generated types say `string`. These narrow them to the real values.
export type ProfileRow = Override<Tables<'profiles'>, { role: Role }>;
export type JobRecord = Override<Tables<'jobs'>, { status: JobStatus }>;
export type AssignmentRow = Tables<'assignments'>;

type DbFunctions = Database['public']['Functions'];

/** One row of list_announcements (an announcement and its author). */
export type AnnouncementRow = Override<
  DbFunctions['list_announcements']['Returns'][number],
  { author_role: Role }
>;

/** One row of list_job_messages. The generated type can't tell that edited_at may be empty. */
export type JobMessageRow = Override<
  DbFunctions['list_job_messages']['Returns'][number],
  { author_role: Role; edited_at: string | null }
>;

/** Check-in times. The generated types can't tell that they may be empty. */
export interface CheckInTimes {
  checked_in_at: string | null;
  checked_out_at: string | null;
}

/** One row of job_check_ins: a crew member's check-in times. */
export type CrewCheckIn = Override<DbFunctions['job_check_ins']['Returns'][number], CheckInTimes>;

/** One row of my_check_ins: my own times on one job. */
export type MyCheckIn = Override<DbFunctions['my_check_ins']['Returns'][number], CheckInTimes>;

/** Someone who can be picked for a crew. */
export type Person = Pick<ProfileRow, 'id' | 'name' | 'role'>;