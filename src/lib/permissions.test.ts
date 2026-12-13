import { describe, it, expect } from 'vitest';
import { PERMISSIONS, can, type Action } from './permissions.ts';
import type { Role } from './nav.ts';

const ROLES: Role[] = ['admin', 'dispatcher', 'supervisor', 'field_worker'];

// The spec's permissions table (SPEC 3.6), written out by hand.
// If someone changes PERMISSIONS, this test fails until the table here is updated too.
const EXPECTED: Record<Action, Role[]> = {
  'job.view_any': ['admin', 'dispatcher'],
  'job.view_own': ['admin', 'dispatcher', 'supervisor', 'field_worker'],
  'job.create': ['admin', 'dispatcher'],
  'job.edit': ['admin', 'dispatcher'],
  'job.delete': ['admin', 'dispatcher'],
  'job.set_status_own': ['admin', 'dispatcher', 'supervisor'],
  'assignment.manage': ['admin', 'dispatcher'],
  'message.post_own_job': ['admin', 'dispatcher', 'supervisor', 'field_worker'],
  'message.post_any_job': ['admin', 'dispatcher'],
  'announcement.post': ['admin', 'dispatcher'],
  'checkin.self': ['supervisor', 'field_worker'],
  'checkin.view_log_own_jobs': ['admin', 'dispatcher', 'supervisor'],
  'checkin.view_log_all': ['admin', 'dispatcher'],
  'user.manage': ['admin'],
  'user.list': ['admin', 'dispatcher'],
  'announcement.view': ['admin', 'dispatcher', 'supervisor', 'field_worker'],
  'announcement.delete': ['admin', 'dispatcher'],
  'message.delete_any': ['admin'],
  'checkin.view_crew': ['admin', 'dispatcher', 'supervisor'],
};

describe('PERMISSIONS', () => {
  it('has exactly the actions in the spec table', () => {
    expect(Object.keys(PERMISSIONS).sort()).toEqual(Object.keys(EXPECTED).sort());
  });

  for (const action of Object.keys(EXPECTED) as Action[]) {
    for (const role of ROLES) {
      const allowed = EXPECTED[action].includes(role);
      it(`${role} ${allowed ? 'can' : 'cannot'} ${action}`, () => {
        expect(can(role, action)).toBe(allowed);
      });
    }
  }

  it('denies an action that is not in the list', () => {
    expect(can('admin', 'job.nonexistent' as unknown as Action)).toBe(false);
  });
});