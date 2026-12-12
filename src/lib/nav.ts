export const ROLE_LABELS = {
  admin: 'Admin',
  dispatcher: 'Dispatcher',
  supervisor: 'Supervisor',
  field_worker: 'Field Worker',
} as const;

// Derived union type of all valid roles ('admin' | 'dispatcher' | 'supervisor' | 'field_worker')
export type Role = keyof typeof ROLE_LABELS;

export interface NavItem {
  label: string;
  href: string;
  roles: readonly Role[];
}

// Navigation labels live here, in one place.
// Only pages built in this bakeoff are listed.
export const NAV_ITEMS: readonly NavItem[] = [
  { label: 'My Jobs', href: '/my-jobs', roles: ['field_worker', 'supervisor'] },
  { label: 'Jobs', href: '/jobs', roles: ['dispatcher', 'admin', 'supervisor', 'field_worker'] },
  { label: 'Profile', href: '/profile', roles: ['admin', 'dispatcher', 'supervisor', 'field_worker'] },
];

export function navFor(role: Role): NavItem[] {
  return NAV_ITEMS.filter((item) => item.roles.includes(role));
}

export function homeFor(role: Role): string {
  return role === 'field_worker' || role === 'supervisor' ? '/my-jobs' : '/jobs';
}