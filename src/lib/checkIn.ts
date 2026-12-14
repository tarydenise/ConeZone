// Shared rules for check-in and check-out (F10).
// The database decides who can check in and when, and records the time itself.
import type { JobStatus } from './jobStatus';
import type { CheckInTimes } from './db';

/** The company works in Mountain time (the database uses the same zone). */
export const COMPANY_TIME_ZONE = 'America/Denver';

/** Statuses a worker can still check in to. Check-out is allowed in any status. */
const CHECK_IN_STATUSES: readonly JobStatus[] = ['open', 'staffed', 'in_progress'];

export interface SupabaseErrorLike {
  code?: string;
  message?: string;
}

const clock = new Intl.DateTimeFormat('en-US', {
  hour: 'numeric',
  minute: '2-digit',
  timeZone: COMPANY_TIME_ZONE,
});

/** "2026-12-12T13:58:00Z" -> "6:58 AM" in company time. */
export function formatClock(iso: string): string {
  // Newer browsers put a narrow no-break space before AM/PM. Swap it for a normal space.
  return clock.format(new Date(iso)).replace(/ /g, ' ');
}

/** Is a Check in button worth showing for a job in this status? */
export function checkInAllowedFor(status: JobStatus): boolean {
  return CHECK_IN_STATUSES.includes(status);
}

/** What a worker sees about their own check-in. */
export function myCheckInText(times: CheckInTimes): string | null {
  if (times.checked_out_at) return `Checked out at ${formatClock(times.checked_out_at)}`;
  if (times.checked_in_at) return `Checked in at ${formatClock(times.checked_in_at)}`;
  return null;
}

/** A crew member's status on the crew list: "Not yet", "In 6:52 AM", or "In 6:52 AM, out 3:35 PM". */
export function crewCheckInText(times: CheckInTimes | undefined): string {
  if (!times?.checked_in_at) return 'Not yet';
  const inText = `In ${formatClock(times.checked_in_at)}`;
  return times.checked_out_at ? `${inText}, out ${formatClock(times.checked_out_at)}` : inText;
}

/** Turn a check-in or check-out error from the database into a message. */
export function checkInErrorText(error: SupabaseErrorLike): string {
  console.error('Check-in request failed:', error);
  // Too early, ended, cancelled, already checked in or out: the database's own words
  if ((error.code === 'PT409' || error.code === 'PT422') && error.message) return `${error.message}.`;
  if (error.code === 'PT403') return 'Only Field Workers and Supervisors check in.';
  if (error.code === 'PT404') return 'You are not on this job\'s crew.';
  return 'Could not reach the server. Try again.';
}
