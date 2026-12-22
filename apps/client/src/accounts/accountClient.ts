import type { SaveV1 } from '../gameplay/saveGame';
import { authoritativeGameClient, type AuthoritativeAccount } from '../gameplay/authoritativeGameClient';

/**
 * Account-facing compatibility API for the incoming launcher screens.
 *
 * This is deliberately an adapter over the authoritative gameplay client. It
 * does not create a database, issue a second token, or authorize save/economy
 * state locally. The launcher can depend on this boundary while the backend
 * remains the single account authority.
 */
export interface GameAccount extends AuthoritativeAccount {
  age?: number;
  location?: string;
  state?: string;
}

export interface AccountDetails {
  displayName?: string;
  age?: number;
  location?: string;
  state?: string;
}

type Result<T> =
  | ({ ok: true } & T)
  | ({ ok: false; error: string; message: string } & Partial<T>);

const accountResult = <T extends { account?: AuthoritativeAccount }>(result: Result<T>): Result<T & { account?: GameAccount }> => result as Result<T & { account?: GameAccount }>;

export const accounts = {
  get authenticated() {
    return authoritativeGameClient.authenticated;
  },

  getToken() {
    return authoritativeGameClient.getToken();
  },

  restore(): Promise<Result<{ account: GameAccount }>> {
    if (!authoritativeGameClient.authenticated) {
      return Promise.resolve({ ok: false, error: 'unauthenticated', message: 'Sign in is required.' });
    }
    return authoritativeGameClient.session().then(accountResult);
  },

  signIn(email: string, password: string): Promise<Result<{ token: string; account: GameAccount }>> {
    return authoritativeGameClient.login(email, password).then(accountResult);
  },

  signUp(email: string, password: string, displayName: string): Promise<Result<{ token: string; account: GameAccount }>> {
    return authoritativeGameClient.register(email, password, displayName).then(accountResult);
  },

  updateAccount(details: AccountDetails) {
    return authoritativeGameClient.updateAccount(details).then(accountResult);
  },

  async save(_save: SaveV1) {
    // Never upload the local wallet, inventory, coordinates or vehicle poses.
    const token = authoritativeGameClient.getToken();
    const result = await authoritativeGameClient.checkpoint();
    if (!result.ok) return result;
    if (token !== authoritativeGameClient.getToken()) return {ok:false as const,error:'session_changed',message:'Sign in again.'};
    return authoritativeGameClient.saveCheckpoint(result.checkpoint.revision);
  },

  signOut() {
    return authoritativeGameClient.logout();
  },
};
