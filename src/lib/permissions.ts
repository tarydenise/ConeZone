import type { Role } from './nav.ts'; // Adjust path to match your roles file

// Which roles may do each action. Used by the interface to hide controls
// and show Access denied. The database policies are the real protection.
export const PERMISSIONS = {
  'job.view_any': ['admin', 'dispatcher'],
  'job.view_own': ['admin', 'dispatcher', 'supervisor', 'field_worker'],
  'job.create': ['admin', 'dispatcher'],
  'job.edit': ['admin', 'dispatcher'],
  'job.delete': ['admin', 'dispatcher'],
  'job.set_status_own': ['admin', 'dispatcher', 'supervisor'],
  'assignment.manage': ['admin', 'dispatcher'],
  'user.manage': ['admin'],
  'user.list': ['admin', 'dispatcher'],
  'announcement.view': ['admin', 'dispatcher', 'supervisor', 'field_worker'],
  'announcement.post': ['admin', 'dispatcher'],
  'announcement.delete': ['admin', 'dispatcher'],
  'message.delete_any': ['admin'],
  'checkin.self': ['field_worker', 'supervisor'],
  'checkin.view_crew': ['admin', 'dispatcher', 'supervisor'], // Supervisors: only jobs they are on
} as const satisfies Record<string, readonly Role[]>;

// Derived union type of all valid permission actions ('job.view_any' | 'job.view_own' | ...)
export type Action = keyof typeof PERMISSIONS;

/** Can this role do this action? Unknown actions are denied. */
export function can(role: Role, action: Action): boolean {
  return (PERMISSIONS[action] as readonly Role[] | undefined)?.includes(role) ?? false;
}