import { Capacitor } from '@capacitor/core';
import type { SaveV1 } from '../gameplay/saveStorage';

export interface AccountDetails {
  fullName: string;
  location: string;
  state: string;
}

export interface GameAccount extends AccountDetails {
  id: string;
  username: string;
  age: number;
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

export const accounts = {
  signIn: (credentials: Credentials) => signInOrUp('signin', credentials),
  signUp: (registration: Registration) => signInOrUp('signup', registration),
  async restore(): Promise<AccountSession | null> {
    let token: string | null;
    try { token = sessionStorage.getItem(tokenKey); } catch { return null; }
    if (!token) return null;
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
    try { await request('signout', 'POST', token); }
    catch (error) {
      if (!(error instanceof AccountRequestError && error.status === 401)) throw error;
    }
  },
};
