import { describe, it, expect, vi } from 'vitest';
import { friendlyUserError, isLastActiveAdmin, isOwnRow, isRole, type UserRow } from './users.ts';

const person = (id: string, role: UserRow['role'], is_active = true): UserRow => ({
  id,
  name: id,
  email: `${id}@example.com`,
  role,
  is_active,
});

describe('isRole', () => {
  it('accepts the four roles', () => {
    for (const role of ['admin', 'dispatcher', 'supervisor', 'field_worker']) expect(isRole(role)).toBe(true);
  });
  it('rejects anything else', () => {
    expect(isRole('owner')).toBe(false);
    expect(isRole('')).toBe(false);
  });
});

describe('isOwnRow', () => {
  it('is true only for my own row', () => {
    expect(isOwnRow('a', person('a', 'admin'))).toBe(true);
    expect(isOwnRow('a', person('b', 'admin'))).toBe(false);
  });
});

describe('isLastActiveAdmin', () => {
  it('is true for the only active Admin', () => {
    const users = [person('a', 'admin'), person('b', 'admin', false), person('c', 'dispatcher')];
    expect(isLastActiveAdmin(users, users[0])).toBe(true);
  });
  it('is false when another active Admin exists', () => {
    const users = [person('a', 'admin'), person('b', 'admin')];
    expect(isLastActiveAdmin(users, users[0])).toBe(false);
  });
  it('is false for people who are not active Admins', () => {
    const users = [person('a', 'admin'), person('b', 'admin', false), person('c', 'supervisor')];
    expect(isLastActiveAdmin(users, users[1])).toBe(false);
    expect(isLastActiveAdmin(users, users[2])).toBe(false);
  });
});

describe('friendlyUserError', () => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  it('passes on the last-Admin message', () => {
    const error = { code: 'PT409', message: 'At least one active Admin is required' };
    expect(friendlyUserError(error, 'x')).toBe('At least one active Admin is required');
  });
  it('explains permission errors', () => {
    expect(friendlyUserError({ code: 'PT403', message: '' }, 'x')).toBe('You do not have permission to do this.');
  });
  it('falls back for anything else', () => {
    expect(friendlyUserError({ code: '500', message: 'boom' }, 'Try again.')).toBe('Try again.');
  });
});
