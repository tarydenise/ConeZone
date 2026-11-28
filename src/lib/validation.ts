export interface SignupInput {
  name: string;
  email: string;
  password: string;
}

export type SignupErrors = Partial<Record<keyof SignupInput, string>>;

export function normalizeEmail(email: unknown): string {
  return String(email ?? '').trim().toLowerCase();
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