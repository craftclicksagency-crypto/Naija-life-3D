import React from 'react';
import type { SupportedActions } from '../character/config/characterAssets';

interface HelpPanelProps {
  isOpen: boolean;
  onClose: () => void;
  /** Actions the active character has animations for. */
  supportedActions?: SupportedActions;
}

export const HelpPanel: React.FC<HelpPanelProps> = ({ isOpen, onClose, supportedActions = { wave: false, sit: false } }) => {
  const actionLabel = [supportedActions.wave && 'Wave', supportedActions.sit && 'Sit / Stand'].filter(Boolean).join(' / ');
  if (!isOpen) return null;

  return (
    <div
      className="glass-panel ui-interactive"
      style={{
        position: 'absolute',
        top: '72px',
        right: '16px',
        width: 'min(360px, calc(100vw - 32px))',
        maxHeight: 'calc(100vh - 180px)',
        overflowY: 'auto',
        padding: '16px',
        zIndex: 50,
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
        <h3 style={{ fontSize: '0.95rem', fontWeight: 700, color: '#fff' }}>🎮 Controls & Guide</h3>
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

      <div style={{ fontSize: '0.8rem', color: 'var(--color-text-main)', display: 'flex', flexDirection: 'column', gap: '12px' }}>
        <div>
          <div style={{ fontWeight: 600, color: 'var(--color-naija-green-bright)', marginBottom: '4px' }}>
            Desktop Keyboard & Mouse
          </div>
          <ul style={{ listStyle: 'none', paddingLeft: 0, display: 'flex', flexDirection: 'column', gap: '4px' }}>
            <li><b>W, A, S, D / Arrows:</b> Walk forward / strafe</li>
            <li><b>Shift (Hold):</b> Sprint</li>
            <li><b>Mouse Drag (Left):</b> Rotate camera view</li>
            <li><b>Mouse Scroll:</b> Zoom in / Zoom out</li>
            {actionLabel && <li><b>E or Space:</b> {actionLabel}</li>}
            <li><b>R:</b> Reset player to spawn point</li>
            <li><b>Esc or P:</b> Pause menu (settings, reset, Leave World)</li>
          </ul>
        </div>

        <div style={{ borderTop: '1px solid var(--color-border)', paddingTop: '8px' }}>
          <div style={{ fontWeight: 600, color: 'var(--color-naija-green-bright)', marginBottom: '4px' }}>
            Mobile Touch Controls
          </div>
          <ul style={{ listStyle: 'none', paddingLeft: 0, display: 'flex', flexDirection: 'column', gap: '4px' }}>
            <li><b>Left Thumbstick:</b> Move 360°</li>
            <li><b>Right Half Drag:</b> Orbit camera view (works while moving)</li>
            <li><b>⏸ (top right):</b> Pause menu</li>
            <li><b>Sprint Button:</b> Tap to lock/unlock sprinting</li>
            {actionLabel && <li><b>Action Button:</b> {actionLabel}</li>}
          </ul>
        </div>

        <div style={{ borderTop: '1px solid var(--color-border)', paddingTop: '8px', fontSize: '0.74rem', color: 'var(--color-text-muted)' }}>
          <b>Exploration test:</b> walk anywhere on the sidewalks, road, parking apron and shop arcades. Buildings are not enterable. Start the optional 🧭 test route from the HUD. Wallet, chat, phone and jobs are simulated demo features.
        </div>
      </div>
    </div>
  );
};
