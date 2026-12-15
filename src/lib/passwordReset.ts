import { validatePassword } from './validation.js';

interface AuthErrorLike {
  code?: string;
  status?: number;
}

export interface NewPasswordErrors {
  password?: string;
  confirmation?: string;
}

/** Was this page opened from a password reset email? `link` is the address's hash as it arrived. */
export function linkState(link: string): 'recovery' | 'expired' | 'none' {
  const params = new URLSearchParams(link.replace(/^#/, ''));
  if (params.get('error') || params.get('error_code')) return 'expired';
  return params.get('type') === 'recovery' && params.get('access_token') ? 'recovery' : 'none';
}

export function validateNewPassword(password: string, confirmation: string): NewPasswordErrors {
  const errors: NewPasswordErrors = {};
  const passwordError = validatePassword(password);
  if (passwordError) errors.password = passwordError;
  else if (confirmation !== password) errors.confirmation = 'Passwords do not match.';
  return errors;
}

export function resetRequestErrorText(error: AuthErrorLike): string {
  if (error.status === 429 || error.code === 'over_email_send_rate_limit') {
    return 'Too many reset emails were sent. Wait a few minutes and try again.';
  }
  return 'Could not send the email. Try again.';
}

export function newPasswordErrorText(error: AuthErrorLike): string {
  if (error.code === 'same_password') return 'Choose a password different from your old one.';
  if (error.code === 'weak_password') return 'Choose a stronger password.';
  if (error.status === 401 || error.status === 403 || error.code === 'session_not_found') {
    return 'This reset link has expired. Request a new one.';
  }
  return 'Could not change your password. Try again.';
}
