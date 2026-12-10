import { describe, it, expect, vi } from 'vitest';
import {
  MESSAGE_MAX_LENGTH,
  PAGE_SIZE,
  canDeleteMessage,
  canEditMessage,
  formatPostedAt,
  friendlyMessageError,
  pageArgs,
  splitPage,
  validateMessageBody,
} from './messages.js';

describe('validateMessageBody', () => {
  it('accepts ordinary text', () => expect(validateMessageBody('Safety meeting Friday')).toBeNull());
  it('rejects empty text', () => expect(validateMessageBody('')).not.toBeNull());
  it('rejects spaces and line breaks only', () => expect(validateMessageBody('  \n\t ')).not.toBeNull());
  it('accepts exactly 2000 characters', () => {
    expect(validateMessageBody('x'.repeat(MESSAGE_MAX_LENGTH))).toBeNull();
  });
  it('rejects 2001 characters and says how many', () => {
    expect(validateMessageBody('x'.repeat(2001))).toContain('2001');
  });
  it('counts after trimming the spaces around it', () => {
    expect(validateMessageBody(`  ${'x'.repeat(MESSAGE_MAX_LENGTH)}  `)).toBeNull();
  });
});

describe('who can edit and delete', () => {
  it('only the author edits', () => {
    expect(canEditMessage('me', 'me')).toBe(true);
    expect(canEditMessage('me', 'someone')).toBe(false);
  });
  it('the author deletes their own message', () => {
    expect(canDeleteMessage('field_worker', 'me', 'me')).toBe(true);
  });
  it('an Admin deletes anyone\'s message', () => {
    expect(canDeleteMessage('admin', 'me', 'someone')).toBe(true);
  });
  it('a Dispatcher cannot delete someone else\'s message', () => {
    expect(canDeleteMessage('dispatcher', 'me', 'someone')).toBe(false);
  });
  it('a Supervisor cannot delete someone else\'s message', () => {
    expect(canDeleteMessage('supervisor', 'me', 'someone')).toBe(false);
  });
});

describe('friendlyMessageError', () => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  it('explains a permission error', () => {
    expect(friendlyMessageError({ code: '42501' }, 'x')).toContain('permission');
  });
  it('explains a missing job', () => {
    expect(friendlyMessageError({ code: 'PT404' }, 'x')).toContain('not found');
  });
  it('falls back for anything else', () => {
    expect(friendlyMessageError({ code: 'oops' }, 'Not posted. Try again.')).toBe('Not posted. Try again.');
  });
});

describe('formatPostedAt', () => {
  const now = new Date(2026, 11, 9, 12, 0);
  it('shows month, day and time this year', () => {
    expect(formatPostedAt(new Date(2026, 9, 22, 7, 40).toISOString(), now)).toBe('Oct 22, 7:40 AM');
  });
  it('adds the year for other years', () => {
    expect(formatPostedAt(new Date(2025, 0, 3, 15, 5).toISOString(), now)).toBe('Jan 3, 2025, 3:05 PM');
  });
});

describe('paging', () => {
  it('asks for one more than a page, from the newest', () => {
    expect(pageArgs(null)).toEqual({ p_limit: PAGE_SIZE + 1 });
  });
  it('asks for the page before the oldest one shown', () => {
    expect(pageArgs({ id: 7, created_at: '2026-10-22T13:40:00+00:00' })).toEqual({
      p_limit: PAGE_SIZE + 1,
      p_before_created_at: '2026-10-22T13:40:00+00:00',
      p_before_id: 7,
    });
  });
  it('shows a full page and says there are more', () => {
    const rows = Array.from({ length: PAGE_SIZE + 1 }, (_, i) => i);
    expect(splitPage(rows)).toEqual({ items: rows.slice(0, PAGE_SIZE), hasMore: true });
  });
  it('says there are no more on a short page', () => {
    expect(splitPage([1, 2, 3])).toEqual({ items: [1, 2, 3], hasMore: false });
  });
});
