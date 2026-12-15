import { describe, expect, it } from 'vitest';
import { linkState, newPasswordErrorText, resetRequestErrorText, validateNewPassword } from './passwordReset';

describe('linkState', () => {
  it('accepts a reset email\'s link', () => {
    expect(linkState('#access_token=abc&expires_in=3600&refresh_token=r&token_type=bearer&type=recovery')).toBe('recovery');
  });
  it('spots an expired or used link', () => {
    expect(linkState('#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid')).toBe('expired');
  });
  it('refuses a visit with no link, or a sign-in link that is not a reset', () => {
    expect(linkState('')).toBe('none');
    expect(linkState('#type=recovery')).toBe('none');
    expect(linkState('#access_token=abc&type=signup')).toBe('none');
  });
});

describe('validateNewPassword', () => {
  it('wants 8 characters, then a matching confirmation', () => {
    expect(validateNewPassword('short', 'short')).toEqual({ password: 'Password must be at least 8 characters.' });
    expect(validateNewPassword('long-enough', 'long-enougH')).toEqual({ confirmation: 'Passwords do not match.' });
    expect(validateNewPassword('long-enough', 'long-enough')).toEqual({});
  });
});

describe('error messages', () => {
  it('explains the email rate limit', () => {
    expect(resetRequestErrorText({ status: 429 })).toBe('Too many reset emails were sent. Wait a few minutes and try again.');
    expect(resetRequestErrorText({ code: 'over_email_send_rate_limit' }))
      .toBe('Too many reset emails were sent. Wait a few minutes and try again.');
    expect(resetRequestErrorText({ status: 500 })).toBe('Could not send the email. Try again.');
  });
  it('explains why a new password was refused', () => {
    expect(newPasswordErrorText({ code: 'same_password' })).toBe('Choose a password different from your old one.');
    expect(newPasswordErrorText({ code: 'weak_password' })).toBe('Choose a stronger password.');
    expect(newPasswordErrorText({ status: 401 })).toBe('This reset link has expired. Request a new one.');
    expect(newPasswordErrorText({ status: 500 })).toBe('Could not change your password. Try again.');
  });
});
