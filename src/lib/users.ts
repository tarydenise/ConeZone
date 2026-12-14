import { ROLE_LABELS, type Role } from './nav';
import type { ProfileRow } from './db';

/** One row of the Users list (list_users). Never phone numbers or passwords. */
export type UserRow = Pick<ProfileRow, 'id' | 'name' | 'role' | 'is_active'> & { email: string };

/** The roles in the order the dropdowns show them. */
export const ROLES = Object.keys(ROLE_LABELS) as Role[];

/** Is this text one of the four roles? */
export function isRole(value: string): value is Role {
  return (ROLES as string[]).includes(value);
}

/**
 * Should this row's controls be locked? Admins can't change their own role or deactivate themselves.
 * This only disables the controls. The database refuses the change either way.
 */
export function isOwnRow(myId: string, user: Pick<UserRow, 'id'>): boolean {
  return myId === user.id;
}

/** Is this user the only active Admin left? Then they can't be demoted or deactivated. */
export function isLastActiveAdmin(users: readonly UserRow[], user: UserRow): boolean {
  if (user.role !== 'admin' || !user.is_active) return false;
  return users.filter((u) => u.role === 'admin' && u.is_active).length <= 1;
}

interface SupabaseErrorLike {
  code?: string;
  message: string;
}

/** Turn a database error into a sentence for the person. */
export function friendlyUserError(error: SupabaseErrorLike, fallback: string): string {
  console.error('User request failed:', error);
  if (error.code === '42501' || error.code === 'PT403') return 'You do not have permission to do this.';
  if (error.code === 'PT404') return 'That user was not found.';
  // PT400 and PT409 messages are written for people (for example "At least one active Admin is required")
  if (error.code === 'PT400' || error.code === 'PT409') return error.message;
  return fallback;
}
