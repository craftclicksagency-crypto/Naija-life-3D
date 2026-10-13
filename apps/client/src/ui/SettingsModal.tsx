import React from 'react';
import { GRAPHICS_PRESETS, GraphicsQuality, GraphicsSettings } from '../types';

interface SettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  settings: GraphicsSettings;
  onUpdateSettings: (newSettings: GraphicsSettings) => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  isOpen,
  onClose,
  settings,
  onUpdateSettings,
}) => {
  if (!isOpen) return null;

  const setPreset = (preset: GraphicsQuality) => onUpdateSettings(GRAPHICS_PRESETS[preset]);

  return (
    <div
      className="glass-panel ui-interactive"
      style={{
        position: 'absolute',
        top: '72px',
        right: '16px',
        width: 'min(340px, calc(100vw - 32px))',
        padding: '16px',
        zIndex: 50,
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '14px' }}>
        <h3 style={{ fontSize: '0.95rem', fontWeight: 700, color: '#fff' }}>⚙️ Visual Settings</h3>
        <button
          onClick={onClose}
          style={{
            background: 'none',
            border: 'none',
            color: 'var(--color-text-muted)',
            fontSize: '1.2rem',
            cursor: 'pointer',
          }}
        >
          ✕
        </button>
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
        <div>
          <label style={{ fontSize: '0.78rem', color: 'var(--color-text-muted)', display: 'block', marginBottom: '8px' }}>
            Graphics Quality Preset
          </label>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '6px' }}>
            {(['low', 'medium', 'high'] as GraphicsQuality[]).map((q) => (
              <button
                key={q}
                onClick={() => setPreset(q)}
                style={{
                  padding: '8px',
                  borderRadius: '6px',
                  border: settings.quality === q ? '2px solid #00d67d' : '1px solid var(--color-border)',
                  background: settings.quality === q ? 'rgba(0, 214, 125, 0.2)' : 'rgba(255, 255, 255, 0.05)',
                  color: settings.quality === q ? '#00d67d' : 'var(--color-text-main)',
                  fontWeight: 700,
                  fontSize: '0.8rem',
                  textTransform: 'capitalize',
                  cursor: 'pointer',
                  transition: 'all 0.15s',
                }}
              >
                {q}
              </button>
            ))}
          </div>
        </div>

        {/* Current profile specs breakdown */}
        <div style={{ background: 'rgba(0,0,0,0.3)', padding: '10px', borderRadius: '6px', fontSize: '0.75rem', display: 'flex', flexDirection: 'column', gap: '4px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between' }}>
            <span style={{ color: 'var(--color-text-muted)' }}>Device Pixel Ratio:</span>
            <span>{settings.dpr}x</span>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between' }}>
            <span style={{ color: 'var(--color-text-muted)' }}>Realtime Shadows:</span>
            <span style={{ color: settings.shadows ? '#00d67d' : '#e5a93c' }}>
              {settings.shadows ? `Enabled (${settings.shadowMapSize}px)` : 'Disabled'}
            </span>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between' }}>
            <span style={{ color: 'var(--color-text-muted)' }}>Antialiasing:</span>
            <span>{settings.antialias ? 'FXAA / Hardware' : 'None'}</span>
          </div>
        </div>
      </div>
    </div>
  );
};
