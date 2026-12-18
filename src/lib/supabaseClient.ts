import { createClient, type SupabaseClient, type User } from '@supabase/supabase-js';
import { buildSafeAuthRedirectUrl } from './domainConfig';

export interface AppAuthUser {
  uid: string;
  email: string | null;
  displayName: string | null;
  photoURL: string | null;
  emailVerified: boolean;
  accessToken?: string;
  isMock?: boolean;
  getIdToken: () => Promise<string>;
}

const metaEnv =
  typeof import.meta !== 'undefined'
    ? ((import.meta as { env?: Record<string, unknown> }).env ?? {})
    : {};

const supabaseUrl = typeof metaEnv.VITE_SUPABASE_URL === 'string' ? metaEnv.VITE_SUPABASE_URL.trim() : '';
const supabaseAnonKey =
  typeof metaEnv.VITE_SUPABASE_ANON_KEY === 'string' ? metaEnv.VITE_SUPABASE_ANON_KEY.trim() : '';

export function isSupabaseConfigured(): boolean {
  return Boolean(
    supabaseUrl &&
      supabaseAnonKey &&
      supabaseUrl.startsWith('http') &&
      !supabaseUrl.includes('<YOUR-PROJECT-REF>')
  );
}

export let supabase: SupabaseClient | null = isSupabaseConfigured()
  ? createClient(supabaseUrl, supabaseAnonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
    })
  : null;

export function setTestSupabaseClient(client: SupabaseClient | null): void {
  const isBrowserRuntime = typeof window !== 'undefined';
  const isViteProd = Boolean(metaEnv.PROD === true || metaEnv.VITE_ENVIRONMENT === 'production');
  const nodeEnv =
    typeof process !== 'undefined' && process.env
      ? {
          NODE_ENV: process.env.NODE_ENV,
          ENVIRONMENT: process.env.ENVIRONMENT,
          NODE_TEST_CONTEXT: process.env.NODE_TEST_CONTEXT,
        }
      : null;
  const isNodeTest =
    Boolean(nodeEnv) &&
    nodeEnv?.ENVIRONMENT !== 'production' &&
    nodeEnv?.NODE_ENV !== 'production' &&
    (nodeEnv?.NODE_ENV === 'test' ||
      Boolean(nodeEnv?.NODE_TEST_CONTEXT) ||
      (typeof process !== 'undefined' &&
        (process.execArgv.some((arg) => arg.includes('test')) ||
          process.argv.some((arg) => arg === '--test' || arg.includes('.test.')))));

  if (isBrowserRuntime || isViteProd || !isNodeTest) {
    throw new Error('setTestSupabaseClient is restricted to Node.js test environments.');
  }
  supabase = client;
}

export function toAppAuthUser(user: User, accessToken?: string): AppAuthUser {
  const meta = (user.user_metadata || {}) as Record<string, unknown>;
  const displayName =
    typeof meta.full_name === 'string'
      ? meta.full_name
      : typeof meta.name === 'string'
        ? meta.name
        : user.email?.split('@')[0] || null;
  const photoURL = typeof meta.avatar_url === 'string' ? meta.avatar_url : null;

  return {
    uid: user.id,
    email: user.email ?? null,
    displayName,
    photoURL,
    emailVerified: Boolean(user.email_confirmed_at),
    accessToken,
    isMock: false,
    getIdToken: async () => {
      if (!supabase) return accessToken || '';
      const { data } = await supabase.auth.getSession();
      return data.session?.access_token || accessToken || '';
    },
  };
}

function getSafeClientRedirectUrl(redirectPath: string): string | undefined {
  const currentOrigin = typeof window !== 'undefined' ? window.location.origin : '';
  const configuredAppUrl =
    typeof metaEnv.VITE_APP_URL === 'string' ? metaEnv.VITE_APP_URL : undefined;
  return buildSafeAuthRedirectUrl({
    redirectPath,
    currentOrigin,
    configuredAppUrl,
  });
}

export async function signInWithSupabaseGoogle(redirectPath = '/'): Promise<void> {
  if (!supabase) {
    throw new Error('Supabase Auth is not configured in this environment.');
  }
  const redirectTo = getSafeClientRedirectUrl(redirectPath);

  const { error } = await supabase.auth.signInWithOAuth({
    provider: 'google',
    options: redirectTo ? { redirectTo } : undefined,
  });
  if (error) throw new Error(error.message);
}

export async function signInWithSupabaseEmailPassword(
  email: string,
  password: string
): Promise<AppAuthUser> {
  if (!supabase) {
    throw new Error('Supabase Auth is not configured in this environment.');
  }
  const { data, error } = await supabase.auth.signInWithPassword({
    email: email.trim(),
    password,
  });
  if (error) throw new Error(error.message);
  if (!data.user) throw new Error('Authentication succeeded without a user record.');
  return toAppAuthUser(data.user, data.session?.access_token);
}

export async function signUpWithSupabaseEmailPassword(
  email: string,
  password: string,
  fullName?: string,
  redirectPath = '/account'
): Promise<{ needsEmailConfirmation: boolean; user: AppAuthUser | null }> {
  if (!supabase) {
    throw new Error('Supabase Auth is not configured in this environment.');
  }
  const emailRedirectTo = getSafeClientRedirectUrl(redirectPath);
  const cleanName = fullName?.trim().slice(0, 120);
  const options: {
    emailRedirectTo?: string;
    data?: { full_name: string };
  } = {};
  if (emailRedirectTo) options.emailRedirectTo = emailRedirectTo;
  if (cleanName) options.data = { full_name: cleanName };

  const { data, error } = await supabase.auth.signUp({
    email: email.trim(),
    password,
    options: Object.keys(options).length > 0 ? options : undefined,
  });
  if (error) throw new Error(error.message);
  return {
    needsEmailConfirmation: !data.session,
    user: data.user ? toAppAuthUser(data.user, data.session?.access_token) : null,
  };
}

export async function requestSupabasePasswordReset(
  email: string,
  redirectPath = '/account'
): Promise<void> {
  if (!supabase) {
    throw new Error('Supabase Auth is not configured in this environment.');
  }
  const cleanEmail = email.trim();
  if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    throw new Error('Please enter a valid email address.');
  }
  const redirectTo = getSafeClientRedirectUrl(redirectPath);
  const { error } = await supabase.auth.resetPasswordForEmail(
    cleanEmail,
    redirectTo ? { redirectTo } : undefined
  );
  if (error) throw new Error(error.message);
}

export async function updateSupabasePassword(newPassword: string): Promise<void> {
  if (!supabase) {
    throw new Error('Supabase Auth is not configured in this environment.');
  }
  if (!newPassword || newPassword.length < 6) {
    throw new Error('New password must be at least 6 characters.');
  }
  const { error } = await supabase.auth.updateUser({ password: newPassword });
  if (error) throw new Error(error.message);
}

export async function resendSupabaseSignupConfirmation(
  email: string,
  redirectPath = '/account'
): Promise<void> {
  if (!supabase) {
    throw new Error('Supabase Auth is not configured in this environment.');
  }
  const cleanEmail = email.trim();
  if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    throw new Error('Please enter a valid email address.');
  }
  const emailRedirectTo = getSafeClientRedirectUrl(redirectPath);
  const { error } = await supabase.auth.resend({
    type: 'signup',
    email: cleanEmail,
    options: emailRedirectTo ? { emailRedirectTo } : undefined,
  });
  if (error) throw new Error(error.message);
}

export async function signOutSupabase(): Promise<void> {
  if (!supabase) return;
  await supabase.auth.signOut();
}
