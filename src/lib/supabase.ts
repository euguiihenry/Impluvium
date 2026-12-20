import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const url = (import.meta.env.VITE_SUPABASE_URL || '').trim();
const anonKey = (
  import.meta.env.VITE_SUPABASE_ANON_KEY ||
  import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ||
  ''
).trim();

export const supabase: SupabaseClient | null =
  url && anonKey ? createClient(url, anonKey) : null;

export const isSupabaseConfigured = Boolean(supabase);

export async function checkBetaEmailAccess(email: string): Promise<boolean> {
  if (!supabase) return true;
  const clean = email.trim().toLowerCase();
  if (!clean) return false;

  const { data, error } = await supabase.rpc('check_beta_email_access', {
    p_email: clean,
  });
  if (error) throw error;
  return Boolean(data);
}

export async function isCurrentUserBetaAllowed(): Promise<boolean> {
  if (!supabase) return true;
  const { data, error } = await supabase.rpc('is_current_user_beta_allowed');
  if (error) throw error;
  return Boolean(data);
}

export async function redeemBetaInvite(
  email: string,
  code: string
): Promise<{ ok: boolean; error?: string }> {
  if (!supabase) return { ok: true };
  const cleanEmail = email.trim().toLowerCase();
  const cleanCode = code.trim();

  const { data, error } = await supabase.rpc('redeem_beta_invite', {
    p_email: cleanEmail,
    p_code: cleanCode,
  });
  if (error) throw error;
  const res = data as { ok?: boolean; error?: string } | null;
  if (!res?.ok) {
    return {
      ok: false,
      error: res?.error || 'Código Beta inválido ou expirado.',
    };
  }
  return { ok: true };
}

export async function signInWithGoogleViaSupabase(
  loginHint?: string,
  options?: { forceConsent?: boolean }
): Promise<void> {
  if (!supabase) {
    throw new Error('Defina VITE_SUPABASE_URL e VITE_SUPABASE_ANON_KEY no .env.');
  }
  const cleanHint = loginHint?.trim().toLowerCase();
  const forceConsent = options?.forceConsent === true;
  const { error } = await supabase.auth.signInWithOAuth({
    provider: 'google',
    options: {
      redirectTo: window.location.origin,
      scopes:
        'https://www.googleapis.com/auth/calendar https://www.googleapis.com/auth/contacts.readonly https://www.googleapis.com/auth/contacts.other.readonly https://www.googleapis.com/auth/drive.file https://www.googleapis.com/auth/drive.appdata https://www.googleapis.com/auth/tasks https://www.googleapis.com/auth/gmail.send https://www.googleapis.com/auth/gmail.modify',
      queryParams: {
        access_type: 'offline',
        ...(forceConsent ? { prompt: 'consent' } : {}),
        ...(cleanHint ? { login_hint: cleanHint } : {}),
      },
    },
  });
  if (error) throw error;
}

export async function signOutSupabase(): Promise<void> {
  await supabase?.auth.signOut();
}
