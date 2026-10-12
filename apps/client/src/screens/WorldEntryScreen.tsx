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
    }, 120);

    return () => clearInterval(interval);
  }, []);

  return (
    <div className="fullscreen-screen">
      <div
        className="glass-panel"
        style={{
          width: '100%',
          maxWidth: '620px',
          padding: '24px',
          display: 'flex',
          flexDirection: 'column',
          gap: '16px',
        }}
      >
        <div>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span className="naija-badge">Abuja Federal Capital Territory</span>
            <span style={{ fontSize: '0.74rem', color: '#00d67d' }}>● Local Simulation Online</span>
          </div>
          <h2 style={{ fontFamily: 'var(--font-display)', fontSize: '1.5rem', fontWeight: 800, color: '#fff', marginTop: '6px' }}>
            District Entry Gate
          </h2>
          <p style={{ fontSize: '0.8rem', color: 'var(--color-text-muted)' }}>
            Citizen: <b>{citizenName}</b>. Select your assigned district entry point.
          </p>
        </div>

        {/* Realistic Wuse 2 District Card with Reference Photo */}
        <div
          onClick={() => setSelectedDistrict('wuse2')}
          style={{
            background: 'rgba(0, 135, 81, 0.15)',
            border: selectedDistrict === 'wuse2' ? '2px solid #00d67d' : '1px solid var(--color-border)',
            borderRadius: '12px',
            overflow: 'hidden',
            cursor: 'pointer',
            boxShadow: '0 8px 24px rgba(0,0,0,0.5)',
          }}
        >
          {/* Street Photo Banner */}
          <div style={{ height: '110px', position: 'relative', overflow: 'hidden' }}>
            <img
              src="/references/ref_wuse2_street.jpg"
              alt="Wuse 2 Abuja"
              style={{ width: '100%', height: '100%', objectFit: 'cover' }}
            />
            <div
              style={{
                position: 'absolute',
                top: 0,
                left: 0,
                width: '100%',
                height: '100%',
                background: 'linear-gradient(to top, rgba(9,13,18,0.92) 0%, transparent 60%)',
              }}
            />
            <div style={{ position: 'absolute', bottom: '8px', left: '12px', right: '12px', display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end' }}>
              <div>
                <span style={{ fontWeight: 800, fontSize: '1.1rem', color: '#fff' }}>Wuse 2 District</span>
                <div style={{ fontSize: '0.72rem', color: '#00d67d' }}>Adetokunbo Ademola & Aminu Kano Strip</div>
              </div>
              <span className="naija-badge">Active Prototype</span>
            </div>
          </div>

          <div style={{ padding: '10px 14px', fontSize: '0.74rem', color: '#cbd5e1' }}>
            Realistic commercial and social district with authentic striped kerbs, plazas, Mama Chidi provisions, and modern vehicles.
          </div>
        </div>

        {/* Locked Expansion Districts */}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
          <div
            style={{
              background: 'rgba(255, 255, 255, 0.02)',
              border: '1px solid rgba(255, 255, 255, 0.06)',
              borderRadius: '8px',
              padding: '10px',
              opacity: 0.55,
            }}
          >
            <div style={{ fontWeight: 600, color: '#fff', fontSize: '0.8rem' }}>Victoria Island, Lagos</div>
            <div style={{ fontSize: '0.68rem', color: '#f5a623' }}>Expansion Phase 2</div>
          </div>

          <div
            style={{
              background: 'rgba(255, 255, 255, 0.02)',
              border: '1px solid rgba(255, 255, 255, 0.06)',
              borderRadius: '8px',
              padding: '10px',
              opacity: 0.55,
            }}
          >
            <div style={{ fontWeight: 600, color: '#fff', fontSize: '0.8rem' }}>Old GRA, Port Harcourt</div>
            <div style={{ fontSize: '0.68rem', color: '#f5a623' }}>Expansion Phase 3</div>
          </div>
        </div>

        {/* Loading Progress Bar */}
        <div style={{ background: 'rgba(0,0,0,0.35)', padding: '12px', borderRadius: '8px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.74rem', marginBottom: '6px' }}>
            <span style={{ color: 'var(--color-text-muted)' }}>
              {isReady ? 'Wuse 2 simulation room synced' : 'Loading district geometry & collision mesh...'}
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

        {/* Buttons */}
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
