import React, { useEffect, useRef, useState } from 'react';
import { testRoute, useTestRoute } from '../world/streetlife/testRoute';

interface PauseMenuProps {
  isOpen: boolean;
  onResume: () => void;
  onOpenSettings: () => void;
  onOpenHelp: () => void;
  onOpenCitizenCard: () => void;
  onResetSpawn: () => void;
  onLeaveWorld: () => void;
  onSignOut: () => void;
  /** Dev builds only. */
  devTools?: { devMode: boolean; onToggleDevMode: () => void; onOpenModeration: () => void } | null;
  /** Location system: current location name, travel, and whether the estate test route applies. */
  locationLabel?: string;
  estateTools?: boolean;
}

/** Pause menu: settings, controls help, reset spawn, test route and Leave World. */
export const PauseMenu: React.FC<PauseMenuProps> = ({
  isOpen,
  onResume,
  onOpenSettings,
  onOpenHelp,
  onOpenCitizenCard,
  onResetSpawn,
  onLeaveWorld,
  onSignOut,
  devTools,
  locationLabel = 'Abuja Estate',
  estateTools = true,
}) => {
  const [confirmLeave, setConfirmLeave] = useState(false);
  const route = useTestRoute();
  const firstButton = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (isOpen) {
      setConfirmLeave(false);
      firstButton.current?.focus();
    }
  }, [isOpen]);

  if (!isOpen) return null;

  return (
    <div className="pause-backdrop ui-interactive" role="dialog" aria-modal="true" aria-label="Pause menu" onClick={onResume}>
      <div className="glass-panel pause-panel" onClick={(e) => e.stopPropagation()}>
        {confirmLeave ? (
          <>
            <h2 className="pause-title">Leave World?</h2>
            <p className="pause-note">You will return to the main menu. Your progress is saved.</p>
            <div style={{ display: 'flex', gap: 8 }}>
              <button type="button" className="btn-secondary pause-item" onClick={() => setConfirmLeave(false)}>
                Stay
              </button>
              <button type="button" className="btn-danger pause-item" onClick={onLeaveWorld}>
                Leave World
              </button>
            </div>
          </>
        ) : (
          <>
            <h2 className="pause-title">Paused</h2>
            <p className="pause-note">Paused · {locationLabel}</p>
            <button ref={firstButton} type="button" className="btn-primary pause-item" onClick={onResume}>
              ▶ Resume
            </button>
            {estateTools && <button
              type="button"
              className="btn-secondary pause-item"
              onClick={() => {
                if (route.active) testRoute.stop();
                else testRoute.start();
                onResume();
              }}
            >
              🧭 {route.active ? 'Hide guided walk' : 'Start guided walk'}
            </button>}
            <button type="button" className="btn-secondary pause-item" onClick={onResetSpawn}>
              ↺ Reset spawn
            </button>
            <button type="button" className="btn-secondary pause-item" onClick={onOpenSettings}>
              ⚙️ Settings
            </button>
            <button type="button" className="btn-secondary pause-item" onClick={onOpenHelp}>
              ❓ Controls
            </button>
            <button type="button" className="btn-secondary pause-item" onClick={onOpenCitizenCard}>
              👤 Citizen card
            </button>
            <button type="button" className="btn-secondary pause-item" onClick={onSignOut}>
              Sign out of account
            </button>
            {devTools && (
              <>
                <button type="button" className="btn-secondary pause-item pause-dev" onClick={devTools.onToggleDevMode}>
                  🛠️ {devTools.devMode ? 'Hide dev tools' : 'Show dev tools'} <small>(dev build)</small>
                </button>
                <button type="button" className="btn-secondary pause-item pause-dev" onClick={devTools.onOpenModeration}>
                  🛡️ Moderation console <small>(dev build)</small>
                </button>
              </>
            )}
            <button type="button" className="btn-danger pause-item" onClick={() => setConfirmLeave(true)}>
              🚪 Leave World
            </button>
          </>
        )}
      </div>
    </div>
  );
};
