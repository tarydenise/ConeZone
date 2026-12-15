import { can, type Action } from './permissions';

export const ROLE_LABELS = {
  admin: 'Admin',
  dispatcher: 'Dispatcher',
  supervisor: 'Supervisor',
  field_worker: 'Field Worker',
} as const;

// Union of all valid roles ('admin' | 'dispatcher' | 'supervisor' | 'field_worker')
export type Role = keyof typeof ROLE_LABELS;

export interface NavItem {
  label: string;
  href: string;
  /* The action a role needs to see this link (from PERMISSION). */
  action: Action;
  /** Hide the link from roles that can do this action, because they have a better page. */
  hideIf?: Action;
}

// Navigation labels live here, in one place.
// Who sees each link comes from PERMISSIONS.
export const NAV_ITEMS: readonly NavItem[] = [
  { label: 'My Jobs', href: '/my-jobs', action: 'job.view_own', hideIf: 'job.view_any' },
  { label: 'Jobs', href: '/jobs', action: 'job.view_any' },
  { label: 'Profile', href: '/profile', action: 'job.view_own' },
  { label: 'Announcements', href: '/announcements', action: 'announcement.view' },
  { label: 'Users', href: '/users', action: 'user.manage' },
];

export function navFor(role: Role): NavItem[] {
  return NAV_ITEMS.filter((item) => can(role, item.action) && !(item.hideIf && can(role, item.hideIf)),
  );
}

/** Office roles start on the full job list. Everyone else starts on their own jobs. */
export function homeFor(role: Role): string {
  return can(role, 'job.view_any') ? '/jobs' : '/my-jobs';
}