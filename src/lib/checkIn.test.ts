import { describe, expect, it, vi } from 'vitest';
import { checkInAllowedFor, checkInErrorText, crewCheckInText, formatClock, myCheckInText } from './checkIn';

describe('formatClock', () => {
  it('shows Mountain Standard Time in winter, whatever the device\'s zone', () => {
    expect(formatClock('2026-12-12T13:58:00Z')).toBe('6:58 AM');
  });
  it('shows Mountain Daylight Time in summer', () => {
    expect(formatClock('2026-07-01T22:35:00Z')).toBe('4:35 PM');
  });
});

describe('checkInAllowedFor', () => {
  it('allows Open, Staffed and In Progress jobs', () => {
    expect(checkInAllowedFor('open')).toBe(true);
    expect(checkInAllowedFor('staffed')).toBe(true);
    expect(checkInAllowedFor('in_progress')).toBe(true);
  });
  it('does not offer it on Cancelled or Completed jobs', () => {
    expect(checkInAllowedFor('cancelled')).toBe(false);
    expect(checkInAllowedFor('completed')).toBe(false);
  });
});

describe('what a worker sees', () => {
  it('shows nothing before checking in', () => {
    expect(myCheckInText({ checked_in_at: null, checked_out_at: null })).toBeNull();
  });
  it('shows the check-in time', () => {
    expect(myCheckInText({ checked_in_at: '2026-12-12T13:58:00Z', checked_out_at: null })).toBe('Checked in at 6:58 AM');
  });
  it('shows the check-out time once out', () => {
    expect(myCheckInText({ checked_in_at: '2026-12-12T13:58:00Z', checked_out_at: '2026-12-12T22:35:00Z' }))
      .toBe('Checked out at 3:35 PM');
  });
});

describe('the crew list status', () => {
  it('says Not yet when there is no record', () => {
    expect(crewCheckInText(undefined)).toBe('Not yet');
    expect(crewCheckInText({ checked_in_at: null, checked_out_at: null })).toBe('Not yet');
  });
  it('shows In, then In and out', () => {
    expect(crewCheckInText({ checked_in_at: '2026-12-12T13:52:00Z', checked_out_at: null })).toBe('In 6:52 AM');
    expect(crewCheckInText({ checked_in_at: '2026-12-12T13:52:00Z', checked_out_at: '2026-12-12T22:35:00Z' }))
      .toBe('In 6:52 AM, out 3:35 PM');
  });
});

describe('checkInErrorText', () => {
  vi.spyOn(console, 'error').mockImplementation(() => {});

  it('passes on the database\'s own words for the time window and repeats', () => {
    expect(checkInErrorText({ code: 'PT422', message: 'Check-in opens 1 hour before the start' }))
      .toBe('Check-in opens 1 hour before the start.');
    expect(checkInErrorText({ code: 'PT409', message: 'You are already checked in' })).toBe('You are already checked in.');
  });
  it('explains roles and crews', () => {
    expect(checkInErrorText({ code: 'PT403' })).toBe('Only Field Workers and Supervisors check in.');
    expect(checkInErrorText({ code: 'PT404' })).toBe('You are not on this job\'s crew.');
  });
  it('treats anything else as a network problem', () => {
    expect(checkInErrorText({ message: 'TypeError: Failed to fetch' })).toBe('Could not reach the server. Try again.');
  });
});
