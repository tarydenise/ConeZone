import type { User } from '@supabase/supabase-js';
import { supabase } from './supabase';
import { can, type Action } from './permissions';
import type { ProfileRow } from './db';

/** The profile fields the app loads for the logged-in user. */
export type Profile = Pick<ProfileRow, 'id' | 'name' | 'role' | 'is_active'>;

export interface AuthContext {
  user: User;
  profile: Profile;
}

export interface ActionAuthContext extends AuthContext {
  allowed: boolean;
}

/** Send the visitor to Login, remembering where they were going. */
export function goToLogin(): void {
  const here = location.pathname + location.search;
  location.href = `/login?redirectTo=${encodeURIComponent(here)}`;
}

// Shared by every island on the page, so the profile loads once.
let currentUser: Promise<AuthContext | null> | undefined;

/**
 * - For protected pages: returns { user, profile } for the logged-in user,
 * - or sends them to Login. This is a convenience check in the browser.
 * - The real protection is Row Level Security in the database.
 */
export function requireUser(): Promise<AuthContext | null> {
  currentUser ??= loadUser();
  return currentUser;
}

async function loadUser(): Promise<AuthContext | null> {
  const { data } = await supabase.auth.getSession();
  const session = data.session;
  if (!session) {
    goToLogin();
    return null;
  }

  const { data: profile } = await supabase
    .from('profiles')
    .select('id, name, role, is_active')
    .eq('id', session.user.id)
    .single<Profile>();

  // Deactivated (or missing) profile: treat as logged out
  if (!profile || !profile.is_active) {
    await supabase.auth.signOut();
    goToLogin();
    return null;
  }

  return { user: session.user, profile };
}

/**
 * - For pages limited to certain roles: returns { user, profile, allowed },
 * - or sends logged-out visitors to Login.
 */
export async function requireAction(action: Action): Promise<ActionAuthContext | null> {
  const result = await requireUser();
  if (!result) return null;
  return { ...result, allowed: can(result.profile.role, action) };
}

export async function logOut(): Promise<void> {
  await supabase.auth.signOut();
  location.href = '/login';
}