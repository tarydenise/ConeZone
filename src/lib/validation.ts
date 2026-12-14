export interface SignupInput {
  name: string;
  email: string;
  password: string;
}

export type SignupErrors = Partial<Record<keyof SignupInput, string>>;

export interface PasswordResetInput {
  password: string;
  confirmPassword: string;
}

export type PasswordResetErrors = Partial<Record<keyof PasswordResetInput, string>>;

export function normalizeEmail(email: unknown): string {
  return String(email ?? '').trim().toLowerCase();
}

export function validateRecoveryEmail(email: string): string | undefined {
  if (!/^\S+@\S+\.\S+$/.test(email)) return 'Enter a valid email address.';
  return undefined;
}

export function validatePasswordReset({
  password,
  confirmPassword
}: PasswordResetInput): PasswordResetErrors {
  const errors: PasswordResetErrors = {};
  if (password.length < 8) errors.password = 'Password must be at least 8 characters.';
  if (!confirmPassword) errors.confirmPassword = 'Confirm your new password.';
  else if (password !== confirmPassword) errors.confirmPassword = 'Passwords do not match.';
  return errors;
}

export function validateSignup({ name, email, password }: SignupInput): SignupErrors {
  const errors: SignupErrors = {};
  if (!name || name.length > 100) errors.name = 'Enter your name (up to 100 characters).';
  if (!/^\S+@\S+\.\S+$/.test(email)) errors.email = 'Enter a valid email address.';
  if (password.length < 8) errors.password = 'Password must be at least 8 characters.';
  return errors;
}

/** Only allow redirects to pages inside this site. */
export function safeRedirectPath(path: unknown): string {
  return typeof path === 'string' && path.startsWith('/') && !path.startsWith('//') ? path : '/';
}