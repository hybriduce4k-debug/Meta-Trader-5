import AsyncStorage from '@react-native-async-storage/async-storage';
import { useCallback, useEffect, useState } from 'react';

const sessionStorageKey = 'piplab-demo-bridge-auth-v1';
const refreshBeforeExpiryMs = 60_000;

type AuthConfig = {
  supabaseUrl: string;
  anonKey: string;
};

type AuthSession = {
  accessToken: string;
  refreshToken: string;
  expiresAt: number;
};

let cachedSession: AuthSession | null | undefined;

function isAuthSession(value: unknown): value is AuthSession {
  if (!value || typeof value !== 'object') return false;
  const session = value as Partial<AuthSession>;
  return typeof session.accessToken === 'string'
    && typeof session.refreshToken === 'string'
    && Number.isFinite(session.expiresAt);
}

async function getAuthConfig(bridgeUrl: string): Promise<AuthConfig> {
  const response = await fetch(`${bridgeUrl}?authConfig=1`, { cache: 'no-store' });
  if (!response.ok) throw new Error(`Could not load hosted Demo sign-in settings (${response.status})`);
  const config = await response.json() as Partial<AuthConfig>;
  if (typeof config.supabaseUrl !== 'string' || typeof config.anonKey !== 'string') {
    throw new Error('Hosted Demo sign-in settings are invalid');
  }
  return { supabaseUrl: config.supabaseUrl.replace(/\/+$/, ''), anonKey: config.anonKey };
}

async function authError(response: Response, fallback: string): Promise<Error> {
  try {
    const body = await response.json() as { msg?: string; message?: string; error_description?: string };
    return new Error(body.error_description || body.message || body.msg || fallback);
  } catch {
    return new Error(fallback);
  }
}

async function readSession(): Promise<AuthSession | null> {
  if (cachedSession !== undefined) return cachedSession;
  const saved = await AsyncStorage.getItem(sessionStorageKey);
  if (!saved) {
    cachedSession = null;
    return null;
  }
  try {
    const parsed: unknown = JSON.parse(saved);
    if (isAuthSession(parsed)) {
      cachedSession = parsed;
      return parsed;
    }
  } catch (error) {
    console.warn('Stored hosted Demo session is invalid and will be removed.', error);
  }
  await AsyncStorage.removeItem(sessionStorageKey);
  cachedSession = null;
  return null;
}

async function storeSession(value: {
  access_token?: unknown;
  refresh_token?: unknown;
  expires_at?: unknown;
  expires_in?: unknown;
}): Promise<AuthSession> {
  if (typeof value.access_token !== 'string' || typeof value.refresh_token !== 'string') {
    throw new Error('Supabase returned an incomplete sign-in session');
  }
  const expiresAt = Number.isFinite(value.expires_at)
    ? Number(value.expires_at) * 1000
    : Date.now() + (Number.isFinite(value.expires_in) ? Number(value.expires_in) : 3600) * 1000;
  const session = { accessToken: value.access_token, refreshToken: value.refresh_token, expiresAt };
  await AsyncStorage.setItem(sessionStorageKey, JSON.stringify(session));
  cachedSession = session;
  return session;
}

export async function signInToDemoBridge(bridgeUrl: string, email: string, password: string): Promise<void> {
  const config = await getAuthConfig(bridgeUrl);
  const response = await fetch(`${config.supabaseUrl}/auth/v1/token?grant_type=password`, {
    method: 'POST',
    headers: { apikey: config.anonKey, 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  if (!response.ok) throw await authError(response, 'Supabase sign-in failed');
  await storeSession(await response.json());
}

export async function getDemoBridgeAccessToken(bridgeUrl: string): Promise<string | null> {
  const session = await readSession();
  if (!session) return null;
  if (session.expiresAt > Date.now() + refreshBeforeExpiryMs) return session.accessToken;

  const config = await getAuthConfig(bridgeUrl);
  const response = await fetch(`${config.supabaseUrl}/auth/v1/token?grant_type=refresh_token`, {
    method: 'POST',
    headers: { apikey: config.anonKey, 'Content-Type': 'application/json' },
    body: JSON.stringify({ refresh_token: session.refreshToken }),
  });
  if ([400, 401, 403].includes(response.status)) {
    await clearDemoBridgeSession();
    return null;
  }
  if (!response.ok) throw await authError(response, 'Could not refresh the hosted Demo session');
  return (await storeSession(await response.json())).accessToken;
}

export async function clearDemoBridgeSession(): Promise<void> {
  cachedSession = null;
  await AsyncStorage.removeItem(sessionStorageKey);
}

export function isHostedBridgeUrl(bridgeUrl: string | null): boolean {
  if (!bridgeUrl) return false;
  try {
    return new URL(bridgeUrl).protocol === 'https:';
  } catch {
    return false;
  }
}

export function useDemoBridgeAuth(bridgeUrl: string | null) {
  const required = isHostedBridgeUrl(bridgeUrl);
  const [loading, setLoading] = useState(required);
  const [authenticated, setAuthenticated] = useState(!required);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    if (!required || !bridgeUrl) {
      setLoading(false);
      setAuthenticated(true);
      setError(null);
      return () => { active = false; };
    }

    setLoading(true);
    void getDemoBridgeAccessToken(bridgeUrl)
      .then((token) => {
        if (active) setAuthenticated(Boolean(token));
      })
      .catch((reason: unknown) => {
        if (active) {
          setAuthenticated(false);
          setError(reason instanceof Error ? reason.message : 'Could not restore the hosted Demo session');
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, [bridgeUrl, required]);

  const signIn = useCallback(async (email: string, password: string) => {
    if (!bridgeUrl || !required) return;
    setLoading(true);
    setError(null);
    try {
      await signInToDemoBridge(bridgeUrl, email, password);
      setAuthenticated(true);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Supabase sign-in failed');
    } finally {
      setLoading(false);
    }
  }, [bridgeUrl, required]);

  const expireSession = useCallback(() => {
    setAuthenticated(false);
    setError('Your session expired or this account is not authorized. Sign in with the approved account.');
    void clearDemoBridgeSession().catch((reason: unknown) => {
      console.error('Could not clear the hosted Demo session.', reason);
    });
  }, []);

  return { required, loading, authenticated, error, signIn, expireSession };
}
