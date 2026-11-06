import React, { useEffect, useState } from 'react';
import { tapProps } from './touchTap';
import { PlayerTransform } from '@naija-life/shared';
import { Minimap, locationName } from './Minimap';
import { GeoMinimap } from './GeoMinimap';
import { NavigationWatcher } from '../world/link/NavigationWatcher';
import { ROUTE_STEPS, currentRouteStep, testRoute, useTestRoute } from '../world/streetlife/testRoute';
import { playerEvents } from '../engine/playerEvents';
import { BasketChip, JobTracker } from './GameplayHUD';

interface InGameHUDProps {
  citizenName: string;
  walletBalance: number;
  playerTransform: PlayerTransform;
  onTogglePhone: () => void;
  onToggleChat: () => void;
  onOpenPause: () => void;
  onOpenJobs: () => void;
  isPhoneOpen: boolean;
  isChatOpen: boolean;
  /** Location system: name shown, and whether the Abuja Estate street tools (minimap, job and route trackers) apply. */
  locationLabel?: string;
  estateTools?: boolean;
  /** Open the full-screen map (tap on the geographic minimap). */
  onOpenLocations?: () => void;
}

/**
 * Compact test-ready HUD: location, demo wallet, minimap, phone, chat, pause.
 * Secondary controls live in the pause menu on every screen size.
 */
export const InGameHUD: React.FC<InGameHUDProps> = ({
  citizenName,
  walletBalance,
  playerTransform,
  onTogglePhone,
  onToggleChat,
  onOpenPause,
  onOpenJobs,
  isPhoneOpen,
  isChatOpen,
  locationLabel = 'Abuja Estate',
  estateTools = true,
  onOpenLocations,
}) => {
  const { x, z } = playerTransform.position;
  const place = estateTools ? locationName(x, z) : null;

  return (
    <>
      <header className="game-header" role="banner">
        <div className="hud-brand">
          <span className="hud-brand-title">
            NAIJA <span style={{ color: 'var(--color-naija-green-bright)' }}>Life</span>
          </span>
          <span className="hud-location" title={`${citizenName} · ${locationLabel}`}>
            📍 {locationLabel}{place ? ` · ${place}` : ''}
          </span>
        </div>

        <button
          type="button"
          className="hud-wallet"
          onClick={onTogglePhone}
          title="Open your wallet"
          aria-label={`Wallet, ${walletBalance.toLocaleString()} naira`}
        >
          <span className="hud-wallet-label">WALLET</span>
          <span className="hud-wallet-amount">₦{walletBalance.toLocaleString()}</span>
        </button>

        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexShrink: 0 }}>
          <button type="button" className="btn-icon hud-btn" {...tapProps(onTogglePhone)} aria-pressed={isPhoneOpen} title="Phone" aria-label="Phone">
            📱
          </button>
          <button type="button" className="btn-icon hud-btn" {...tapProps(onToggleChat)} aria-pressed={isChatOpen} title="Nearby chat" aria-label="Chat">
            💬
          </button>
          <button type="button" className="btn-icon hud-btn" {...tapProps(onOpenPause)} title="Pause menu (Esc)" aria-label="Pause menu">
            ⏸
          </button>
        </div>
      </header>

      <div className="hud-right-stack ui-interactive">
        {estateTools && (
          <button type="button" aria-label="Minimap — open the map" title="Open the map" data-testid="estate-minimap" {...tapProps(() => onOpenLocations?.())}
            style={{ padding: 0, border: 'none', background: 'none', borderRadius: '50%', cursor: 'pointer' }}>
            <Minimap playerX={x} playerZ={z} rotationY={playerTransform.rotationY} />
          </button>
        )}
        {!estateTools && <GeoMinimap playerX={x} playerZ={z} rotationY={playerTransform.rotationY} onOpenMap={onOpenLocations} />}
        {estateTools && <BasketChip />}
        {estateTools && <JobTracker playerX={x} playerZ={z} onOpenJobs={onOpenJobs} />}
        {estateTools && <RouteTracker />}
      </div>

      <HudNotices />
      <NavigationWatcher />
    </>
  );
};

/** Optional exploration objective with live distance to the current marker. */
const RouteTracker: React.FC = () => {
  const route = useTestRoute();
  const [collapsed, setCollapsed] = useState(false);
  const step = currentRouteStep(route);
  const done = route.active && route.step >= ROUTE_STEPS.length;

  if (!route.active) {
    return (
      <button type="button" className="glass-panel hud-route hud-route-start" onClick={() => testRoute.start()}>
        🧭 Start guided walk
      </button>
    );
  }

  return (
    <div className="glass-panel hud-route" aria-live="polite">
      <button type="button" className="hud-route-head" onClick={() => setCollapsed((c) => !c)} aria-expanded={!collapsed}>
        <span>🧭 GUIDED WALK {done ? '✓' : `${route.step + 1}/${ROUTE_STEPS.length}`}</span>
        <span aria-hidden>{collapsed ? '▸' : '▾'}</span>
      </button>
      {!collapsed && (
        <div className="hud-route-body">
          {done ? (
            <>
              <div style={{ color: '#00d67d', fontWeight: 700 }}>Route complete</div>
              <div>
                Time {(((route.completedAt ?? 0) - (route.startedAt ?? 0)) / 1000).toFixed(0)} s
              </div>
              <div style={{ display: 'flex', gap: 6, marginTop: 6 }}>
                <button type="button" className="btn-secondary hud-route-btn" onClick={() => testRoute.start()}>Again</button>
                <button type="button" className="btn-secondary hud-route-btn" onClick={() => testRoute.stop()}>Hide</button>
              </div>
            </>
          ) : (
            step && (
              <>
                <div style={{ fontWeight: 700, color: '#fff' }}>{step.title}</div>
                <div>{step.hint}</div>
                {route.distance !== null && <div style={{ color: '#00d67d' }}>{route.distance.toFixed(0)} m to marker</div>}
              </>
            )
          )}
        </div>
      )}
    </div>
  );
};

/** Short-lived recovery / stuck notices from the player controller. */
const HudNotices: React.FC = () => {
  const [notice, setNotice] = useState<string | null>(null);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const unsubscribe = playerEvents.subscribe((e) => {
      if (timer) clearTimeout(timer);
      if (e.type === 'recovered') setNotice('Returned to your last safe position.');
      else if (e.type === 'stuck') setNotice('Stuck? Open ⏸ Pause → Reset spawn.');
      else if (e.type === 'unstuck') setNotice(null);
      else if (e.type === 'notice') setNotice(e.text);
      if (e.type !== 'unstuck') timer = setTimeout(() => setNotice(null), 5000);
    });
    return () => {
      unsubscribe();
      if (timer) clearTimeout(timer);
    };
  }, []);
  if (!notice) return null;
  return (
    <div className="hud-notice" role="status">
      {notice}
    </div>
  );
};
