import { useState, type FormEvent } from 'react';
import { districtById } from '@naija-life/shared';
import type { AccountDetails, GameAccount } from '../accounts/accountClient';
import type { SaveV1 } from '../gameplay/saveStorage';
import { OpeningArtwork, OpeningTitle, StateSuggestions } from './AccountScreen';

interface WelcomeScreenProps {
  account: GameAccount;
  saved: SaveV1 | null;
  localSave: SaveV1 | null;
  startInProfile?: boolean;
  onPlay: () => void;
  onContinue: () => void;
  onManageCharacter: () => void;
  onSettings: () => void;
  onUpdateAccount: (details: AccountDetails) => Promise<void>;
  onImportSave: () => void;
  onSignOut?: () => Promise<void>;
}

export function WelcomeScreen({
  account, saved, localSave, startInProfile, onPlay, onContinue, onManageCharacter, onSettings, onUpdateAccount, onImportSave, onSignOut,
}: WelcomeScreenProps) {
  const [view, setView] = useState<'menu' | 'new' | 'profile' | 'import'>(startInProfile ? 'profile' : 'menu');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  async function updateProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    setBusy(true);
    setMessage('');
    setError('');
    try {
      await onUpdateAccount({
        fullName: String(fields.get('fullName') ?? ''),
        location: String(fields.get('location') ?? ''),
        state: String(fields.get('state') ?? ''),
      });
      setMessage('Profile saved.');
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Could not save your profile.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className={view === 'profile' ? 'game-opening welcome-city account-opening' : 'game-opening welcome-city'}>
      <OpeningArtwork />
      <div className="opening-content">
        <OpeningTitle />
        {view === 'profile' ? (
          <section className="account-panel opening-actions" aria-labelledby="profile-title">
            <h2 id="profile-title">Your profile</h2>
            <p>{onSignOut ? '@' + account.username : 'Saved on this device'}{account.age !== null && ' · Age ' + account.age}</p>
            {saved?.displayName && <p>Character · {saved.displayName}</p>}
            <button type="button" className="opening-primary" onClick={onManageCharacter}>{saved ? 'Manage character' : 'Create character'}</button>
            <button type="button" onClick={onSettings}>Game settings</button>
            {!saved && localSave && <button type="button" onClick={() => setView('import')}>Import a save from this device</button>}
            <form className="account-form" onSubmit={updateProfile}>
              <label>Full name<input name="fullName" defaultValue={account.fullName} autoComplete="name" required minLength={2} maxLength={100} /></label>
              <label>City or town<input name="location" defaultValue={account.location} autoComplete="address-level2" required maxLength={80} /></label>
              <label>State<input name="state" list="nigerian-states" defaultValue={account.state} autoComplete="address-level1" required maxLength={80} /></label>
              <StateSuggestions />
              <button type="submit" disabled={busy}>Save profile</button>
              {message && <p role="status">{message}</p>}
              {error && <p className="account-error" role="alert">{error}</p>}
            </form>
            <div className="account-profile-actions">
              <button type="button" onClick={() => setView('menu')}>Back</button>
              {onSignOut && <button type="button" disabled={busy} onClick={() => {
                setBusy(true);
                void onSignOut().catch(error => {
                  setError(error.message ?? 'Could not sign out.');
                  setBusy(false);
                });
              }}>Sign out</button>}
            </div>
          </section>
        ) : view === 'new' || view === 'import' ? (
          <section className="opening-actions" aria-labelledby="confirmation-heading">
            <h2 id="confirmation-heading">{view === 'new' ? 'Start a new game?' : 'Import your local save?'}</h2>
            <p>{view === 'new' ? 'Your current save will be replaced when you finish creating the character.' : 'A copy of this device’s save will be linked to your account.'}</p>
            <button type="button" className="opening-primary" onClick={view === 'new' ? onPlay : () => { onImportSave(); setView('profile'); }}>
              {view === 'new' ? 'Start new game' : 'Import save'}
            </button>
            <button type="button" autoFocus onClick={() => setView(view === 'new' ? 'menu' : 'profile')}>Cancel</button>
          </section>
        ) : (
          <nav className="opening-actions" aria-label="Main menu">
            <p className="opening-save">
              {saved ? [saved.displayName, districtById(saved.location)?.displayName].filter(Boolean).join(' · ') : onSignOut ? '@' + account.username : null}
            </p>
            <button type="button" className="opening-primary" onClick={saved ? onContinue : onPlay}>
              <span className="opening-play-icon" aria-hidden="true" />
              {saved ? 'Continue' : 'Play'}
            </button>
            <button type="button" onClick={() => setView('profile')}>Profile</button>
            {saved && <button type="button" onClick={() => setView('new')}>New game</button>}
          </nav>
        )}
      </div>
    </main>
  );
}
