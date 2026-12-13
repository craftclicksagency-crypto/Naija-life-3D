import { useCallback, useEffect, useRef, useState, type ComponentType } from 'react';
import { DEFAULT_DISTRICT, districtById } from '@naija-life/shared';
import { accounts, type AccountDetails, type AccountSession, type GameAccount } from './accounts/accountClient';
import { readAccountSave, storeAccountSave, type SaveV1 } from './gameplay/saveStorage';
import { AccountScreen } from './screens/AccountScreen';
import { LoadingOverlay } from './ui/LoadingOverlay';

interface GameProps {
  account: GameAccount;
  openingSave: SaveV1 | null;
  syncSave: (save: SaveV1) => void;
  onUpdateAccount: (details: AccountDetails) => Promise<void>;
  onSignOut: () => Promise<void>;
}

function SignedInGame({ session }: { session: AccountSession }) {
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
    const pending = accounts.save(session.token, save)
      .catch(error => console.warn('The local save is waiting to sync.', error))
      .finally(() => uploads.current.delete(pending));
    uploads.current.add(pending);
  }, [session.token]);

  const updateAccount = useCallback(async (details: AccountDetails) => {
    setAccount(await accounts.update(session.token, details));
  }, [session.token]);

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

  if (Game) return <Game account={account} openingSave={saved} syncSave={syncSave} onUpdateAccount={updateAccount} onSignOut={signOut} />;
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
  const [restoring, setRestoring] = useState(true);
  const [session, setSession] = useState<AccountSession | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    const timer = window.setTimeout(() => setSplash(false), Math.max(0, 3000 - performance.now()));
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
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

  if (session) return <>
    <SignedInGame session={session} />
    {splash && <LoadingOverlay message="Opening Naija Life" />}
  </>;
  if (splash) return <LoadingOverlay message="Opening Naija Life" />;
  if (restoring) return <LoadingOverlay message="Checking your sign-in" offerReloadOnDelay />;
  return <AccountScreen onSignedIn={setSession} initialError={error} />;
}
