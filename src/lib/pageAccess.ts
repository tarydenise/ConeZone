import type { Action } from './permissions.ts';

/**
 * Who can open each page.
 * 'public'    = anyone, even logged out
 * 'signed_in' = any active user
 * an Action   = only roles allowed that action in PERMISSIONS
 *
 * Adding a page? Add one line here, or the pageAccess test fails.
 * This only controls what the interface shows. The database still enforces the real rules.
 */
export type PageRule = 'public' | 'signed_in' | Action;

export const PAGE_ACCESS: Record<string, PageRule> = {
  '/': 'signed_in', // sends each role to their home page
  '/login': 'public',
  '/signup': 'public',
  '/forgot-password': 'public',
  '/reset-password': 'public', // only a reset email's link opens its form
  '/404': 'public',
  '/my-jobs': 'job.view_own',
  '/jobs': 'job.view_any',
  '/jobs/new': 'job.create',
  '/jobs/edit': 'job.edit',
  '/jobs/view': 'job.view_own', // and the database only returns jobs you're on
  '/announcements': 'announcement.view',
  '/users': 'user.manage',
  '/profile': 'signed_in',
};