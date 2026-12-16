import { useCallback, useEffect, useRef, useState, type ComponentType } from 'react';
import { DEFAULT_DISTRICT, districtById } from '@naija-life/shared';
import { accounts, isOffline, offline, type AccountDetails, type AccountSession, type GameAccount } from './accounts/accountClient';
import { readAccountSave, storeAccountSave, type SaveV1 } from './gameplay/saveStorage';
import { AccountScreen, GuestAgeGate } from './screens/AccountScreen';
import { LoadingOverlay } from './ui/LoadingOverlay';

interface GameProps {
  account: GameAccount;
  openingSave: SaveV1 | null;
  syncSave: (save: SaveV1) => void;
  onUpdateAccount: (details: AccountDetails) => Promise<void>;
  onSignOut?: () => Promise<void>;
}

const enableAccounts = import.meta.env.VITE_ENABLE_ACCOUNTS === 'true';

function SessionGame({ session }: { session: AccountSession }) {
  const [account, setAccount] = useState(session.account);
  const [Game, setGame] = useState<ComponentType<GameProps>>();
  const [failed, setFailed] = useState(false);
  const uploads = useRef(new Set<Promise<unknown>>());
  const [saved] = useState(() => {
    const local = readAccountSave(session.account.id);
    if (local && local.savedAt > (session.save?.savedAt ?? -1)) return local;
    return session.save;
  });
  const district = districtById(saved?.location ?? DEFAULT_DISTRICT);

  const syncSave = useCallback((save: SaveV1) => {
    // Offline play keeps the save on this device only.
    if (isOffline(session)) { storeAccountSave(session.account.id, save); return; }
    const pending = accounts.save(session.token, save)
      .catch(error => console.warn('The local save is waiting to sync.', error))
      .finally(() => uploads.current.delete(pending));
    uploads.current.add(pending);
  }, [session]);

  const updateAccount = useCallback(async (details: AccountDetails) => {
    setAccount(isOffline(session) ? offline.update(session.account, details) : await accounts.update(session.token, details));
  }, [session]);

  useEffect(() => {
    if (!saved) return;
    if (saved !== session.save) syncSave(saved);
    else storeAccountSave(session.account.id, saved);
  }, [saved, session.account.id, session.save, syncSave]);

  useEffect(() => {
    let active = true;
    void import('./App').then(({ App }) => {
      if (active) setGame(() => App);
    }).catch(error => {
      console.error('Could not load the game', error);
      if (active) setFailed(true);
    });
    return () => { active = false; };
  }, []);

  async function signOut() {
    try {
      await Promise.allSettled(uploads.current);
      await accounts.signOut(session.token);
    }
    finally { location.reload(); }
  }

  if (Game) return <Game account={account} openingSave={saved} syncSave={syncSave}
    onUpdateAccount={updateAccount} onSignOut={isOffline(session) ? undefined : signOut} />;
  return (
    <LoadingOverlay
      message={failed ? 'The game could not load.' : 'Preparing ' + (district?.displayName ?? 'your district')}
      onReload={failed ? () => location.reload() : undefined}
      offerReloadOnDelay
    />
  );
}

export function GameLauncher() {
  const [splash, setSplash] = useState(true);
  const [restoring, setRestoring] = useState(enableAccounts);
  const [session, setSession] = useState<AccountSession | null>(() => enableAccounts ? null : offline.guest());
  const [error, setError] = useState('');

  useEffect(() => {
    const timer = window.setTimeout(() => setSplash(false), Math.max(0, 3000 - performance.now()));
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (!enableAccounts) return;
    let active = true;
    void accounts.restore().then(value => {
      if (active) setSession(value);
    }).catch(error => {
      if (active) setError(error.message ?? 'Could not restore your sign-in.');
    }).finally(() => {
      if (active) setRestoring(false);
    });
    return () => { active = false; };
  }, []);

  // A guest with no stated age answers one question first (no adult content for an unknown age).
  if (session && session.account.age === null && isOffline(session)) return splash
    ? <LoadingOverlay message="Opening Naija Life" />
    : <GuestAgeGate onConfirmed={setSession} />;
  if (session) return <>
    <SessionGame session={session} />
    {splash && <LoadingOverlay message="Opening Naija Life" />}
  </>;
  if (splash) return <LoadingOverlay message="Opening Naija Life" />;
  if (restoring) return <LoadingOverlay message="Checking your sign-in" offerReloadOnDelay />;
  return <AccountScreen onSignedIn={setSession} initialError={error} />;
}
