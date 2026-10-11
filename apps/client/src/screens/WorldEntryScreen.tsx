import React, { useState, useEffect } from 'react';

interface WorldEntryScreenProps {
  citizenName: string;
  onEnterWorld: () => void;
  onLeaveWorld: () => void;
}

export const WorldEntryScreen: React.FC<WorldEntryScreenProps> = ({
  citizenName,
  onEnterWorld,
  onLeaveWorld,
}) => {
  const [selectedDistrict, setSelectedDistrict] = useState('wuse2');
  const [connectionProgress, setConnectionProgress] = useState(0);
  const [isReady, setIsReady] = useState(false);

  useEffect(() => {
    let progress = 0;
    const interval = setInterval(() => {
      progress += 25;
      if (progress >= 100) {
        progress = 100;
        setIsReady(true);
        clearInterval(interval);
      }
      setConnectionProgress(progress);
    }, 150);

    return () => clearInterval(interval);
  }, []);

  return (
    <div className="fullscreen-screen">
      <div
        className="glass-panel"
        style={{
          width: '100%',
          maxWidth: '560px',
          padding: '28px',
          display: 'flex',
          flexDirection: 'column',
          gap: '20px',
        }}
      >
        <div>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span className="naija-badge">Abuja Federal Capital Territory</span>
            <span style={{ fontSize: '0.74rem', color: '#00d67d' }}>● Local Simulation Online</span>
          </div>
          <h2 style={{ fontFamily: 'var(--font-display)', fontSize: '1.6rem', fontWeight: 800, color: '#fff', marginTop: '6px' }}>
            World Entry Gate
          </h2>
          <p style={{ fontSize: '0.82rem', color: 'var(--color-text-muted)' }}>
            Welcome, citizen <b>{citizenName}</b>. Select your assigned district entry point.
          </p>
        </div>

        {/* District Selection Cards */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
          {/* Active Wuse 2 District */}
          <div
            onClick={() => setSelectedDistrict('wuse2')}
            style={{
              background: selectedDistrict === 'wuse2' ? 'rgba(0, 135, 81, 0.22)' : 'rgba(255, 255, 255, 0.04)',
              border: selectedDistrict === 'wuse2' ? '2px solid #00d67d' : '1px solid var(--color-border)',
              borderRadius: '10px',
              padding: '14px',
              cursor: 'pointer',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
            }}
          >
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <span style={{ fontWeight: 700, color: '#fff', fontSize: '0.95rem' }}>
                  Wuse 2, Abuja
                </span>
                <span className="naija-badge" style={{ fontSize: '0.65rem' }}>Prototype M1</span>
              </div>
              <div style={{ fontSize: '0.74rem', color: 'var(--color-text-muted)', marginTop: '2px' }}>
                Adetokunbo Ademola & Aminu Kano strip • Commercial & Social district
              </div>
            </div>
            <div style={{ textAlign: 'right' }}>
              <span style={{ color: '#00d67d', fontWeight: 700, fontSize: '0.8rem' }}>READY</span>
            </div>
          </div>

          {/* Locked / Planned expansions */}
          <div
            style={{
              background: 'rgba(255, 255, 255, 0.02)',
              border: '1px solid rgba(255, 255, 255, 0.06)',
              borderRadius: '10px',
              padding: '12px 14px',
              opacity: 0.55,
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
            }}
          >
            <div>
              <span style={{ fontWeight: 600, color: '#fff', fontSize: '0.88rem' }}>
                Victoria Island, Lagos
              </span>
              <div style={{ fontSize: '0.72rem', color: 'var(--color-text-muted)' }}>
                Phase 2 Expansion • Financial & Coastal district
              </div>
            </div>
            <span style={{ fontSize: '0.72rem', color: '#f5a623' }}>Expansion Roadmap</span>
          </div>

          <div
            style={{
              background: 'rgba(255, 255, 255, 0.02)',
              border: '1px solid rgba(255, 255, 255, 0.06)',
              borderRadius: '10px',
              padding: '12px 14px',
              opacity: 0.55,
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
            }}
          >
            <div>
              <span style={{ fontWeight: 600, color: '#fff', fontSize: '0.88rem' }}>
                Old GRA, Port Harcourt & Kano City
              </span>
              <div style={{ fontSize: '0.72rem', color: 'var(--color-text-muted)' }}>
                Future Regional Expansion Districts
              </div>
            </div>
            <span style={{ fontSize: '0.72rem', color: '#f5a623' }}>Expansion Roadmap</span>
          </div>
        </div>

        {/* Connection Status & Progress */}
        <div style={{ background: 'rgba(0,0,0,0.35)', padding: '12px', borderRadius: '8px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.74rem', marginBottom: '6px' }}>
            <span style={{ color: 'var(--color-text-muted)' }}>
              {isReady ? 'Room instance synced' : 'Initialising district collision mesh...'}
            </span>
            <span style={{ color: '#00d67d', fontWeight: 700 }}>{connectionProgress}%</span>
          </div>
          <div style={{ width: '100%', height: '6px', background: 'rgba(255,255,255,0.1)', borderRadius: '3px', overflow: 'hidden' }}>
            <div
              style={{
                width: `${connectionProgress}%`,
                height: '100%',
                background: 'linear-gradient(90deg, #008751, #00d67d)',
                transition: 'width 0.2s ease-out',
              }}
            />
          </div>
        </div>

        {/* Action Buttons: "Enter World" and "Leave World" */}
        <div style={{ display: 'flex', gap: '10px' }}>
          <button
            type="button"
            className="btn-secondary"
            onClick={onLeaveWorld}
            style={{ flex: 1 }}
          >
            ← Leave World (Menu)
          </button>
          <button
            type="button"
            className="btn-primary"
            onClick={onEnterWorld}
            disabled={!isReady}
            style={{ flex: 2, padding: '12px', opacity: isReady ? 1 : 0.6 }}
          >
            Enter Wuse 2 World →
          </button>
        </div>
      </div>
    </div>
  );
};
