import { Capacitor } from '@capacitor/core';
import { moveAccountSave, type SaveV1 } from '../gameplay/saveStorage';

export interface AccountDetails {
  fullName: string;
  location: string;
  state: string;
}

export interface GameAccount extends AccountDetails {
  id: string;
  username: string;
  age: number | null;
}

export interface AccountSession {
  token: string;
  account: GameAccount;
  save: SaveV1 | null;
}

interface Credentials {
  username: string;
  password: string;
}

type Registration = Credentials & AccountDetails & { age: number };
const tokenKey = 'naija-life-3d.account-session';

class AccountRequestError extends Error {
  constructor(message: string, readonly status: number) { super(message); }
}

function apiBase() {
  const configured = import.meta.env.VITE_ACCOUNT_API_URL?.trim();
  if (!configured && Capacitor.isNativePlatform()) {
    throw new Error('The account service address is missing from this app build.');
  }
  const url = new URL(configured || location.origin);
  if (url.protocol !== 'https:' && !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)) {
    throw new Error('Open the game over HTTPS to sign in.');
  }
  return url.origin;
}

async function request<T>(path: string, method: string, token?: string, data?: unknown, keepAlive = false): Promise<T> {
  const target = apiBase() + '/api/accounts/' + path;
  const headers = new Headers({ accept: 'application/json' });
  if (token) headers.set('authorization', 'Bearer ' + token);
  if (data !== undefined) headers.set('content-type', 'application/json');
  const body = data === undefined ? undefined : JSON.stringify(data);
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 15000);
  try {
    const response = await fetch(target, {
      method, headers, body, signal: controller.signal, keepalive: keepAlive && !!body && body.length < 16000,
    });
    const payload = await response.json().catch(() => null);
    if (!response.ok) throw new AccountRequestError(payload?.message ?? 'The account service is unavailable.', response.status);
    if (!payload) throw new Error('The account service did not return a response.');
    return payload as T;
  } catch (error) {
    if (error instanceof TypeError || controller.signal.aborted) {
      throw new Error('Could not reach the account service. Please try again.');
    }
    throw error;
  } finally {
    window.clearTimeout(timer);
  }
}

function setToken(token: string | null) {
  try {
    if (token) sessionStorage.setItem(tokenKey, token);
    else sessionStorage.removeItem(tokenKey);
  } catch { /* Keep the active session in memory when storage is blocked. */ }
}

async function signInOrUp(path: 'signin' | 'signup', credentials: Credentials | Registration) {
  const session = await request<AccountSession>(path, 'POST', undefined, credentials);
  setToken(session.token);
  return session;
}

/**
 * Offline play: a profile kept only on this device, for when the account service can't be reached
 * (the Android build has no service address yet; a phone on the LAN uses plain HTTP). It never talks
 * to the server: saves stay in this device's storage, and the profile is not an online account.
 */
export const OFFLINE_TOKEN = 'offline';
const offlineKey = 'naija-life-3d.offline-profile';

export const isOffline = (session: AccountSession) => session.token === OFFLINE_TOKEN;

function readOfflineProfile(): GameAccount | null {
  try {
    const value = JSON.parse(localStorage.getItem(offlineKey) ?? 'null');
    return value && typeof value.id === 'string' && (value.age === null || typeof value.age === 'number')
      ? value as GameAccount : null;
  } catch { return null; }
}

function writeOfflineProfile(profile: GameAccount) {
  try { localStorage.setItem(offlineKey, JSON.stringify(profile)); } catch { /* Keep it for this session only. */ }
}

export const offline = {
  /** The profile already on this device, if any. */
  profile: readOfflineProfile,
  /** Start (or continue) offline play. A new profile needs a name and an age; the age keeps the child-account rules. */
  start(details?: { fullName: string; age: number }): AccountSession {
    let profile = readOfflineProfile();
    if (details) {
      const fullName = details.fullName.trim().slice(0, 100);
      const username = (fullName.split(/\s+/)[0] ?? '').replace(/[^a-zA-Z0-9_]/g, '').slice(0, 24) || 'Player';
      profile = { id: profile?.id ?? 'offline-' + crypto.randomUUID(), username, fullName, age: details.age, location: profile?.location ?? '', state: profile?.state ?? '' };
      writeOfflineProfile(profile);
    }
    if (!profile) throw new Error('Enter your name and age to play offline.');
    setToken(OFFLINE_TOKEN);
    return { token: OFFLINE_TOKEN, account: profile, save: null };
  },
  /** A guest states their age once (stored on this device); the child-account rules depend on it. */
  setGuestAge(age: number): AccountSession {
    if (!Number.isInteger(age) || age < 1 || age > 120) throw new Error('Enter your age as a whole number.');
    const profile = { ...(readOfflineProfile() ?? { id: 'guest', username: 'Guest', fullName: '', location: '', state: '' }), age };
    writeOfflineProfile(profile);
    return { token: OFFLINE_TOKEN, account: profile, save: null };
  },
  guest(): AccountSession {
    const profile = readOfflineProfile() ?? {
      id: 'guest', username: 'Guest', fullName: '', age: null, location: '', state: '',
    };
    writeOfflineProfile(profile);
    return { token: OFFLINE_TOKEN, account: profile, save: null };
  },
  update(account: GameAccount, details: AccountDetails): GameAccount {
    const profile = readOfflineProfile() ?? account;
    const next = { ...profile, ...details };
    writeOfflineProfile(next);
    return next;
  },
};

export const accounts = {
  signIn: (credentials: Credentials) => signInOrUp('signin', credentials),
  /** A guest or offline player who makes an account keeps the progress from this device (the launcher uploads it). */
  async signUp(registration: Registration) {
    const session = await signInOrUp('signup', registration);
    const guest = readOfflineProfile();
    if (guest) moveAccountSave(guest.id, session.account.id);
    return session;
  },
  async restore(): Promise<AccountSession | null> {
    let token: string | null;
    try { token = sessionStorage.getItem(tokenKey); } catch { return null; }
    if (!token) return null;
    if (token === OFFLINE_TOKEN) {
      try { return offline.start(); } catch { setToken(null); return null; }
    }
    try {
      return { token, ...await request<Omit<AccountSession, 'token'>>('me', 'GET', token) };
    } catch (error) {
      if (error instanceof AccountRequestError && error.status === 401) {
        setToken(null);
        return null;
      }
      throw error;
    }
  },
  async update(token: string, details: AccountDetails) {
    const result = await request<{ account: GameAccount }>('me', 'PATCH', token, details);
    return result.account;
  },
  save: (token: string, save: SaveV1) => request<{ ok: true }>('save', 'PUT', token, save, true),
  async signOut(token: string) {
    setToken(null);
    if (token === OFFLINE_TOKEN) return;
    try { await request('signout', 'POST', token); }
    catch (error) {
      if (!(error instanceof AccountRequestError && error.status === 401)) throw error;
    }
  },
};
