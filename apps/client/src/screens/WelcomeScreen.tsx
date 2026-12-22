import React, { useState } from 'react';
import { authoritativeGameClient } from '../gameplay/authoritativeGameClient';

interface WelcomeScreenProps {
  onSignInSuccess: (username: string) => void;
  onGoToCharacterCreator: () => void;
}

export const WelcomeScreen: React.FC<WelcomeScreenProps> = ({
  onSignInSuccess,
  onGoToCharacterCreator,
}) => {
  const [tab, setTab] = useState<'signin' | 'register' | 'recover'>('signin');
  const [username, setUsername] = useState('Chidi_Wuse2');
  const [password, setPassword] = useState('');
  const [email, setEmail] = useState('chidi@naijalife.ng');
  const [isAdultConfirmed, setIsAdultConfirmed] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdultConfirmed) {
      setErrorMsg('You must certify that you are 18 years or older to access NAIJA Life.');
      return;
    }
    setErrorMsg('');

    if (tab === 'register') {
      const result = await authoritativeGameClient.register(email, password, username || 'Citizen');
      if (!result.ok) { setErrorMsg(result.message); return; }
      onGoToCharacterCreator();
    } else if (tab === 'signin') {
      const result = await authoritativeGameClient.login(email, password);
      if (!result.ok) { setErrorMsg(result.message); return; }
      onSignInSuccess(result.account.displayName);
    } else {
      const result = await authoritativeGameClient.requestPasswordRecovery(email);
      if (!result.ok) { setErrorMsg(result.message); return; }
      setErrorMsg('If that account exists, recovery instructions have been sent.');
    }
  };

  const handlePlayDemo = () => {
    if (!isAdultConfirmed) {
      setErrorMsg('Please confirm you are 18 or older to play.');
      return;
    }
    onGoToCharacterCreator();
  };

  return (
    <div className="fullscreen-screen">
      <div
        className="glass-panel"
        style={{
          width: '100%',
          maxWidth: '520px',
          padding: '28px',
          display: 'flex',
          flexDirection: 'column',
          gap: '18px',
          position: 'relative',
          overflow: 'hidden',
        }}
      >
        {/* Realistic Wuse 2 Street Visual Backdrop Header */}
        <div
          style={{
            height: '140px',
            margin: '-28px -28px 4px -28px',
            position: 'relative',
            overflow: 'hidden',
            borderBottom: '2px solid rgba(0, 214, 125, 0.4)',
          }}
        >
          <img
            src="/references/ref_wuse2_street.jpg"
            alt="Wuse 2 Abuja Reference"
            style={{
              width: '100%',
              height: '100%',
              objectFit: 'cover',
              filter: 'brightness(0.65)',
            }}
          />
          <div
            style={{
              position: 'absolute',
              top: 0,
              left: 0,
              width: '100%',
              height: '100%',
              background: 'linear-gradient(to bottom, rgba(8,11,15,0.2) 0%, rgba(8,11,15,0.95) 100%)',
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'flex-end',
              padding: '16px 24px',
            }}
          >
            <div style={{ display: 'flex', gap: '8px', marginBottom: '4px' }}>
              <span className="adult-badge">🔞 18+ Adults Only</span>
              <span className="naija-badge">Abuja FCT</span>
            </div>
            <h1
              style={{
                fontFamily: 'var(--font-display)',
                fontSize: '1.85rem',
                fontWeight: 800,
                color: '#fff',
                letterSpacing: '-0.02em',
                lineHeight: 1.1,
              }}
            >
              NAIJA <span style={{ color: 'var(--color-naija-green-bright)' }}>Life</span>
            </h1>
            <p style={{ fontSize: '0.76rem', color: '#cbd5e1' }}>
              Adults-Only Nigerian Multiplayer Society Simulator
            </p>
          </div>
        </div>

        {/* Play Demo: the primary path for testers */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
          <label style={{ display: 'flex', alignItems: 'center', gap: '10px', fontSize: '0.8rem', color: '#e2e8f0', minHeight: '44px', cursor: 'pointer' }}>
            <input
              type="checkbox"
              checked={isAdultConfirmed}
              onChange={(e) => {
                setIsAdultConfirmed(e.target.checked);
                setErrorMsg('');
              }}
              style={{ width: '22px', height: '22px', accentColor: '#00d67d' }}
            />
            I confirm I am 18 or older
          </label>
          <button
            type="button"
            className="btn-primary"
            onClick={handlePlayDemo}
            style={{ width: '100%', minHeight: '56px', fontSize: '1.15rem', fontWeight: 800 }}
          >
            ▶ Play
          </button>
          {errorMsg && (
            <div role="alert" style={{ fontSize: '0.76rem', color: '#f87171' }}>
              {errorMsg}
            </div>
          )}
          <p style={{ fontSize: '0.72rem', color: 'var(--color-text-muted)', textAlign: 'center' }}>
            Live your life in Abuja: walk the real streets of Wuse II, shop, work and make a home. Single-player for now — your progress is saved on this device.
          </p>
        </div>

        <details className="demo-account">
          <summary style={{ cursor: 'pointer', fontSize: '0.76rem', color: '#94a3b8', minHeight: '44px', display: 'flex', alignItems: 'center' }}>
            Online account (coming soon)
          </summary>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', marginTop: '8px' }}>
          {/* Auth Tabs */}
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(3, 1fr)',
              gap: '6px',
              background: 'rgba(0,0,0,0.3)',
              padding: '4px',
              borderRadius: '8px',
            }}
          >
            <button
              type="button"
              onClick={() => { setTab('signin'); setErrorMsg(''); }}
              style={{
                padding: '7px',
                minHeight: '44px',
                borderRadius: '6px',
                border: 'none',
                background: tab === 'signin' ? 'var(--color-naija-green)' : 'transparent',
                color: '#fff',
                fontSize: '0.78rem',
                fontWeight: tab === 'signin' ? 700 : 500,
                cursor: 'pointer',
              }}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => { setTab('register'); setErrorMsg(''); }}
              style={{
                padding: '7px',
                minHeight: '44px',
                borderRadius: '6px',
                border: 'none',
                background: tab === 'register' ? 'var(--color-naija-green)' : 'transparent',
                color: '#fff',
                fontSize: '0.78rem',
                fontWeight: tab === 'register' ? 700 : 500,
                cursor: 'pointer',
              }}
            >
              Register
            </button>
            <button
              type="button"
              onClick={() => { setTab('recover'); setErrorMsg(''); }}
              style={{
                padding: '7px',
                minHeight: '44px',
                borderRadius: '6px',
                border: 'none',
                background: tab === 'recover' ? 'var(--color-naija-green)' : 'transparent',
                color: '#fff',
                fontSize: '0.78rem',
                fontWeight: tab === 'recover' ? 700 : 500,
                cursor: 'pointer',
              }}
            >
              Recover
            </button>
          </div>

          {errorMsg && (
            <div style={{ color: 'var(--color-danger)', fontSize: '0.76rem', textAlign: 'center' }}>
              ⚠️ {errorMsg}
            </div>
          )}

          {/* Form */}
          <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
            {tab !== 'recover' && (
              <div>
                <label style={{ fontSize: '0.76rem', color: 'var(--color-text-muted)', display: 'block', marginBottom: '4px' }}>
                  Citizen Username / Phone
                </label>
                <input
                  className="form-input"
                  type="text"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="e.g. Chidi_Wuse2"
                  required
                />
              </div>
            )}

            {tab === 'register' && (
              <div>
                <label style={{ fontSize: '0.76rem', color: 'var(--color-text-muted)', display: 'block', marginBottom: '4px' }}>
                  Email Address
                </label>
                <input
                  className="form-input"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@domain.ng"
                  required
                />
              </div>
            )}

            {tab === 'recover' && (
              <div>
                <label style={{ fontSize: '0.76rem', color: 'var(--color-text-muted)', display: 'block', marginBottom: '4px' }}>
                  Account Email
                </label>
                <input
                  className="form-input"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="Registered email address"
                  required
                />
              </div>
            )}

            {tab !== 'recover' && (
              <div>
                <label style={{ fontSize: '0.76rem', color: 'var(--color-text-muted)', display: 'block', marginBottom: '4px' }}>
                  Access Password
                </label>
                <input
                  className="form-input"
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  required
                />
              </div>
            )}

            {/* Age Gate Requirement */}
            <label style={{ display: 'flex', alignItems: 'center', gap: '10px', minHeight: '44px', cursor: 'pointer', fontSize: '0.75rem', color: 'var(--color-text-main)' }}>
              <input
                type="checkbox"
                checked={isAdultConfirmed}
                onChange={(e) => setIsAdultConfirmed(e.target.checked)}
                style={{ width: '22px', height: '22px', flexShrink: 0, accentColor: 'var(--color-naija-green-bright)' }}
              />
              <span>
                I certify that I am <b>18 years of age or older</b>, and agree to the Adults-Only Nigerian Society guidelines.
              </span>
            </label>

            <button type="submit" className="btn-primary" style={{ width: '100%', padding: '12px', minHeight: '48px', marginTop: '4px' }}>
              {tab === 'signin' ? 'Sign In & Enter Abuja' : tab === 'register' ? 'Continue to Character Creation →' : 'Send Recovery Link'}
            </button>
          </form>
          </div>
        </details>
      </div>
    </div>
  );
};
