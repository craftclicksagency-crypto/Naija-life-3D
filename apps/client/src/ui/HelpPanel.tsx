import React from 'react';
import type { SupportedActions } from '../character/config/characterAssets';
import { FLEET_MANIFEST } from '../world/vehicles/fleet';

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

        <div style={{ borderTop: '1px solid var(--color-border)', paddingTop: '8px' }}>
          <div style={{ fontWeight: 600, color: 'var(--color-naija-green-bright)', marginBottom: '4px' }}>
            Driving
          </div>
          <ul style={{ listStyle: 'none', paddingLeft: 0, display: 'flex', flexDirection: 'column', gap: '4px' }}>
            <li><b>E at the driver&apos;s door:</b> get in · <b>E when stopped:</b> get out</li>
            <li><b>W / S or the pedals:</b> drive and brake (hold to reverse) · <b>A / D or the wheel:</b> steer</li>
            <li><b>Arrows / Wheel button:</b> choose how you steer on screen · <b>H or Horn (hold):</b> horn</li>
            <li><b>C:</b> first person (from the seat) or third person</li>
            <li><b>Auto drive:</b> choose a place on the map, then My Car → Auto drive; steer or brake to take over</li>
            <li><b>Cars:</b> buy one in the phone&apos;s Car Dealer app; find it in My Cars</li>
          </ul>
        </div>

        <div style={{ borderTop: '1px solid var(--color-border)', paddingTop: '8px', fontSize: '0.74rem', color: 'var(--color-text-muted)' }}>
          <b>Getting around:</b> walk the sidewalks, roads, parking apron and shop arcades. Some buildings can be entered (shop, restaurant, home). Follow the optional 🧭 guided walk from the HUD, and open the map from the minimap or your phone. Naira in Naija Life is in-game money with no real-world value.
        </div>

        <div style={{ borderTop: '1px solid var(--color-border)', paddingTop: '8px', fontSize: '0.7rem', color: 'var(--color-text-muted)' }} data-testid="model-credits">
          <div style={{ fontWeight: 600, color: 'var(--color-text-main)', marginBottom: '4px' }}>3D car models (CC BY 4.0)</div>
          {Object.values(FLEET_MANIFEST).map((m) => (
            <div key={m.id} style={{ marginBottom: 4 }}>
              “{m.title ?? m.name}” by {(m.author ?? '').replace(/\s*\(.*\)$/, '')}, {(m.licence ?? '').split(/\s+/)[0]}, {m.sourceUrl}
            </div>
          ))}
          <div style={{ marginBottom: 4 }}>All car models were modified for the game: rescaled, split into body and wheels, simplified into levels of detail, with textures resized and materials merged.</div>
          <div style={{ marginBottom: 4 }}>Map data © OpenStreetMap contributors (ODbL).</div>
          <div style={{ marginBottom: 4 }}>Terrain: produced using Copernicus WorldDEM-30 © DLR e.V. 2010-2014 and © Airbus Defence and Space GmbH 2014-2018 provided under COPERNICUS by the European Union and ESA; all rights reserved.</div>
          <div data-testid="face-scan-credit">
            Face-photo step: MediaPipe Face Landmarker by Google, Apache License 2.0.{' '}
            <a href={`${import.meta.env.BASE_URL}licences/third-party-notices.txt`} target="_blank" rel="noreferrer" style={{ color: 'inherit' }}>Notices</a>
            {' · '}
            <a href={`${import.meta.env.BASE_URL}licences/mediapipe-LICENSE.txt`} target="_blank" rel="noreferrer" style={{ color: 'inherit' }}>Licence text</a>
          </div>
        </div>
      </div>
    </div>
  );
};
