import React from 'react';

interface HeaderProps {
  onToggleHelp: () => void;
  onToggleSettings: () => void;
  onToggleStats: () => void;
  onResetPosition: () => void;
  isHelpOpen: boolean;
  isSettingsOpen: boolean;
  isStatsOpen: boolean;
}

export const Header: React.FC<HeaderProps> = ({
  onToggleHelp,
  onToggleSettings,
  onToggleStats,
  onResetPosition,
  isHelpOpen,
  isSettingsOpen,
  isStatsOpen,
}) => {
  return (
    <header className="glass-panel ui-interactive" style={{ padding: '10px 16px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <h1 style={{ fontFamily: 'var(--font-display)', fontSize: '1.25rem', fontWeight: 800, letterSpacing: '-0.02em', color: '#ffffff' }}>
              Naija Life <span style={{ color: 'var(--color-naija-green-bright)' }}>3D</span>
            </h1>
            <span className="naija-badge">M1 Test</span>
          </div>
          <p style={{ fontSize: '0.72rem', color: 'var(--color-text-muted)', marginTop: '2px' }}>
            Development test scene • Wuse 2 Movement Proof
          </p>
        </div>
      </div>

      <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
        <button
          className="btn-primary"
          onClick={onResetPosition}
          title="Reset player to spawn point (Key: R)"
          style={{ padding: '6px 12px', fontSize: '0.78rem' }}
        >
          <span>↺</span>
          <span className="desktop-only">Reset Spawn</span>
        </button>

        <button
          className="btn-icon"
          onClick={onToggleStats}
          title="Toggle performance stats"
          style={{ borderColor: isStatsOpen ? 'var(--color-naija-green-bright)' : undefined }}
        >
          📊
        </button>

        <button
          className="btn-icon"
          onClick={onToggleSettings}
          title="Graphics Quality Settings"
          style={{ borderColor: isSettingsOpen ? 'var(--color-naija-green-bright)' : undefined }}
        >
          ⚙️
        </button>

        <button
          className="btn-icon"
          onClick={onToggleHelp}
          title="Controls and Help Guide"
          style={{ borderColor: isHelpOpen ? 'var(--color-naija-green-bright)' : undefined }}
        >
          ❓
        </button>
      </div>
    </header>
  );
};
