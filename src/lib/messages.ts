// Shared rules for job messages (F9) and announcements (F11).
// The database checks the same rules; these give a quick, clear message first.
import type { Role } from './nav';
import { can } from './permissions';

/** The most characters a message or announcement can have (the database allows the same). */
export const MESSAGE_MAX_LENGTH = 2000;

/** How many messages or announcements load at a time. */
export const PAGE_SIZE = 50;

/** Something a list was loaded up to, so the next page can start just before it. */
export interface PageCursor {
  id: number;
  created_at: string;
}

export interface SupabaseErrorLike {
  code?: string;
  message?: string;
}

/** Returns a message to show, or null if the text can be sent. */
export function validateMessageBody(text: string): string | null {
  const body = text.trim();
  if (body.length === 0) return 'Write something first.';
  if (body.length > MESSAGE_MAX_LENGTH) {
    return `Keep it to ${MESSAGE_MAX_LENGTH} characters or fewer (this has ${body.length}).`;
  }
  return null;
}

/** Only the author can edit a message. */
export function canEditMessage(myId: string, authorId: string): boolean {
  return myId === authorId;
}

/** The author can delete their own message, and an Admin can delete any. */
export function canDeleteMessage(role: Role, myId: string, authorId: string): boolean {
  return myId === authorId || can(role, 'message.delete_any');
}

/** Turn a Supabase error into a message the user can act on. */
export function friendlyMessageError(error: SupabaseErrorLike, fallback: string): string {
  console.error('Message request failed:', error);
  if (error.code === '42501' || error.code === 'PT403') return 'You do not have permission to do this.';
  if (error.code === 'PT404') return 'This job was not found, or you are no longer on its crew.';
  if (error.code === '23514') return `Messages must be 1 to ${MESSAGE_MAX_LENGTH} characters.`;
  return fallback;
}

const sameYear = new Intl.DateTimeFormat('en-US', {
  month: 'short',
  day: 'numeric',
  hour: 'numeric',
  minute: '2-digit',
});
const otherYear = new Intl.DateTimeFormat('en-US', {
  month: 'short',
  day: 'numeric',
  year: 'numeric',
  hour: 'numeric',
  minute: '2-digit',
});

/** "2026-10-22T13:40:00Z" -> "Oct 22, 7:40 AM" (local time; the year is added if it isn't this year) */
export function formatPostedAt(iso: string, now: Date = new Date()): string {
  const when = new Date(iso);
  const format = when.getFullYear() === now.getFullYear() ? sameYear : otherYear;
  // Newer browsers use a narrow no-break space before AM/PM. Swap it for a normal space.
  return format.format(when).replace(/ /g, ' ');
}

/** Arguments that ask a list function for the page before `cursor` (the first page if null). */
export function pageArgs(cursor: PageCursor | null): {
  p_before_created_at?: string;
  p_before_id?: number;
  p_limit: number;
} {
  // One extra row tells us whether there are more to load
  const base = { p_limit: PAGE_SIZE + 1 };
  return cursor ? { ...base, p_before_created_at: cursor.created_at, p_before_id: cursor.id } : base;
}

/** Split a page that asked for one extra row into what to show and whether more exist. */
export function splitPage<T>(rows: readonly T[]): { items: T[]; hasMore: boolean } {
  return { items: rows.slice(0, PAGE_SIZE), hasMore: rows.length > PAGE_SIZE };
}
