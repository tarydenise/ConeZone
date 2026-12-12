export interface SignupInput {
  name: string;
  email: string;
  password: string;
}

export type SignupErrors = Partial<Record<keyof SignupInput, string>>;

export interface ProfileInput {
  name: string;
  phone: string;
  certifications: string;
}

export type ProfileErrors = Partial<Record<keyof ProfileInput, string>>;

export function normalizeEmail(email: unknown): string {
  return String(email ?? '').trim().toLowerCase();
}

export function validateSignup({ name, email, password }: SignupInput): SignupErrors {
  const errors: SignupErrors = {};
  if (!name.trim() || name.trim().length > 100) errors.name = 'Enter your name (up to 100 characters).';
  if (!/^\S+@\S+\.\S+$/.test(email)) errors.email = 'Enter a valid email address.';
  const passwordError = validatePassword(password);
  if (passwordError) errors.password = passwordError;
  return errors;
}

export function validatePassword(password: string): string | undefined {
  if (password.length < 8) return 'Password must be at least 8 characters.';
  return undefined;
}

export function validateProfile({ name, phone, certifications }: ProfileInput): ProfileErrors {
  const errors: ProfileErrors = {};
  const cleanName = name.trim();
  if (!cleanName || cleanName.length > 100) {
    errors.name = 'Enter your name (1 to 100 characters).';
  }
  if (phone.length > 20 || (phone !== '' && !/^[0-9+() -]+$/.test(phone))) {
    errors.phone = 'Use only digits, spaces, +, -, and parentheses (up to 20 characters).';
  }
  if (certifications.length > 500) {
    errors.certifications = 'Certifications must be 500 characters or fewer.';
  }
  return errors;
}

/** Only allow redirects to pages inside this site. */
export function safeRedirectPath(path: unknown): string {
  return typeof path === 'string' && path.startsWith('/') && !path.startsWith('//') ? path : '/';
}