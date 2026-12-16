import { useState, type FormEvent } from 'react';
import { NIGERIAN_STATES } from '@naija-life/shared';
import { accounts, offline, type AccountSession } from '../accounts/accountClient';
import './opening.css';
import './accounts.css';

export function OpeningArtwork() {
  return (
    <picture>
      <source media="(max-width: 900px)" srcSet="/references/abuja-opening-mobile.webp" />
      <img className="opening-art" src="/references/abuja-opening.webp" alt="" fetchPriority="high" />
    </picture>
  );
}

/**
 * Guests (no account) state their age before playing. Until they do the game treats nobody as an adult:
 * an unknown age must not unlock adult content (romance, armory, nightlife).
 */
export function GuestAgeGate({ onConfirmed }: { onConfirmed: (session: AccountSession) => void }) {
  const [error, setError] = useState('');
  function confirm(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    try {
      onConfirmed(offline.setGuestAge(Number(new FormData(event.currentTarget).get('age'))));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Please try again.');
    }
  }
  return (
    <main className="game-opening account-opening">
      <OpeningArtwork />
      <div className="opening-content">
        <OpeningTitle />
        <section className="account-panel opening-actions" aria-labelledby="age-title">
          <h2 id="age-title">How old are you?</h2>
          <form className="account-form" onSubmit={confirm}>
            <p>We ask once. Players under 18 get the family version of the city. Your answer stays on this device.</p>
            <label>Age<input name="age" type="number" min="1" max="120" step="1" inputMode="numeric" required autoFocus /></label>
            {error && <p className="account-error" role="alert">{error}</p>}
            <button type="submit" className="opening-primary">Continue</button>
          </form>
        </section>
      </div>
    </main>
  );
}

export function OpeningTitle() {
  return <header>
    <p className="opening-location"><span aria-hidden="true" />Abuja, Nigeria</p>
    <h1>NAIJA <em>LIFE</em></h1>
  </header>;
}

export function StateSuggestions() {
  return <datalist id="nigerian-states">
    {NIGERIAN_STATES.map(state => <option key={state.id} value={state.name} />)}
  </datalist>;
}

export function AccountScreen({ onSignedIn, initialError }: { onSignedIn: (session: AccountSession) => void; initialError?: string }) {
  const [mode, setMode] = useState<'signin' | 'signup' | 'offline'>('signin');
  const signup = mode === 'signup';
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(initialError ?? '');
  const [offlineProfile] = useState(() => offline.profile());

  function switchTo(next: typeof mode) { setMode(next); setError(''); }

  function playOffline(event?: FormEvent<HTMLFormElement>) {
    event?.preventDefault();
    try {
      if (!event) return onSignedIn(offline.start());
      const fields = new FormData(event.currentTarget);
      onSignedIn(offline.start({ fullName: String(fields.get('fullName') ?? ''), age: Number(fields.get('age')) }));
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Please try again.');
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const fields = new FormData(event.currentTarget);
    const get = (key: string) => String(fields.get(key) ?? '');
    const credentials = { username: get('username'), password: get('password') };
    setBusy(true);
    setError('');
    try {
      const session = signup
        ? await accounts.signUp({ ...credentials, fullName: get('fullName'), age: Number(get('age')), location: get('location'), state: get('state') })
        : await accounts.signIn(credentials);
      onSignedIn(session);
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Please try again.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="game-opening account-opening">
      <OpeningArtwork />
      <div className="opening-content">
        <OpeningTitle />
        <section className="account-panel opening-actions" aria-labelledby="account-title">
          <h2 id="account-title">{mode === 'offline' ? 'Play offline' : signup ? 'Create your account' : 'Sign in'}</h2>
          {mode === 'offline' ? (
            <form className="account-form" key="offline" onSubmit={playOffline}>
              <p>Play without an account. Your progress is saved on this device only and does not move to other devices.</p>
              <label>Your name<input name="fullName" autoComplete="name" required minLength={2} maxLength={100} defaultValue={offlineProfile?.fullName} /></label>
              <label>Age<input name="age" type="number" min="1" max="120" step="1" inputMode="numeric" required defaultValue={offlineProfile?.age ?? undefined} /></label>
              {error && <p className="account-error" role="alert">{error}</p>}
              <button type="submit" className="opening-primary">Start playing</button>
            </form>
          ) : <form className="account-form" key={signup ? 'signup' : 'signin'} onSubmit={submit}>
            <label>Username
              <input name="username" autoComplete="username" autoCapitalize="none" spellCheck={false} required minLength={3} maxLength={24} pattern="[a-zA-Z0-9_]{3,24}" />
            </label>
            {signup && <p>Use 3–24 letters, numbers or underscores. Your username is yours alone.</p>}
            <label>Password
              <input type="password" name="password" autoComplete={signup ? 'new-password' : 'current-password'} required minLength={12} maxLength={128} />
            </label>
            {signup && <>
              <p>Use at least 12 characters.</p>
              <label>Full name<input name="fullName" autoComplete="name" required minLength={2} maxLength={100} /></label>
              <div className="account-fields">
                <label>Age<input name="age" type="number" min="1" max="120" step="1" inputMode="numeric" required /></label>
                <label>City or town<input name="location" autoComplete="address-level2" required maxLength={80} /></label>
              </div>
              <label>State<input name="state" list="nigerian-states" autoComplete="address-level1" required maxLength={80} /></label>
              <StateSuggestions />
            </>}
            {error && <p className="account-error" role="alert">{error}</p>}
            <button type="submit" className="opening-primary" disabled={busy}>
              {busy ? 'Please wait…' : signup ? 'Sign up' : 'Sign in'}
            </button>
          </form>}
          {mode !== 'signin' && <button type="button" disabled={busy} onClick={() => switchTo('signin')}>Already have an account? Sign in</button>}
          {mode !== 'signup' && <button type="button" disabled={busy} onClick={() => switchTo('signup')}>New to Naija Life? Sign up</button>}
          {mode !== 'offline' && (offlineProfile
            ? <button type="button" disabled={busy} onClick={() => playOffline()}>Continue offline</button>
            : <button type="button" disabled={busy} onClick={() => switchTo('offline')}>Play offline on this device</button>)}
        </section>
      </div>
    </main>
  );
}
