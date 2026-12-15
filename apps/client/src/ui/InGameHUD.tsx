import React, { useEffect, useState } from 'react';
import { tapProps } from './touchTap';
import { PlayerTransform } from '@naija-life/shared';
import { Minimap, locationName } from './Minimap';
import { GeoMinimap } from './GeoMinimap';
import { NavigationWatcher } from '../world/link/NavigationWatcher';
import { ROUTE_STEPS, currentRouteStep, testRoute, useTestRoute } from '../world/streetlife/testRoute';
import { playerEvents } from '../engine/playerEvents';
import { BasketChip, JobTracker } from './GameplayHUD';
import { useEconomy } from '../gameplay/demoEconomy';
import { triggerNairaSpray } from '../gameplay/nairaSpray';
import { MISSION_DESTINATIONS, missions, useMissions } from '../gameplay/missions';
import { useConvoy } from '../gameplay/convoy';
import { armory, useArmory } from '../gameplay/armory';
import { useVehicleOccupancy } from '../gameplay/vehicleOccupancy';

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
  /** Non-blocking 2.5s HUD banner shown when crossing between districts by road. */
  roadBanner?: string | null;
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
  roadBanner = null,
}) => {
  const { x, z } = playerTransform.position;
  const place = estateTools ? locationName(x, z) : null;
  const econ = useEconomy();
  const mState = useMissions();
  const convoyState = useConvoy();
  const armoryState = useArmory();
  const vehicleOcc = useVehicleOccupancy();
  const activeOp = missions.activeMission();
  // Phones (short landscape or narrow portrait) get a smaller minimap so it never covers the view ahead.
  const miniSize = typeof window !== 'undefined' && (window.innerHeight <= 480 || window.innerWidth <= 480) ? 84 : 104;
  const [sprayToast, setSprayToast] = useState<{ ok: boolean; text: string } | null>(null);

  const handleSpray = () => {
    const res = triggerNairaSpray(1000);
    setSprayToast({ ok: res.ok, text: res.message });
  };

  useEffect(() => {
    if (!sprayToast) return;
    const t = setTimeout(() => setSprayToast(null), 2400);
    return () => clearTimeout(t);
  }, [sprayToast]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.repeat) return;
      if (e.key !== 'g' && e.key !== 'G') return;
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT' || target.isContentEditable)) {
        return;
      }
      const res = triggerNairaSpray(1000);
      setSprayToast({ ok: res.ok, text: res.message });
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  return (
    <>
      <header className="game-header" role="banner">
        <div className="hud-brand">
          <span className="hud-brand-title">
            NAIJA <span style={{ color: 'var(--color-naija-green-bright)' }}>Life</span>
          </span>
          <span className="hud-location" title={`${citizenName} · ${locationLabel}`}>
            📍 {locationLabel}{place ? ` · ${place}` : ''}
            <span data-testid="hud-clout" style={{ marginLeft: 8, color: '#fcd34d', fontWeight: 700 }}>
              ⭐ {econ.clout}
            </span>
            {econ.streetHeat > 0 && (
              <span data-testid="hud-heat" style={{ marginLeft: 6, color: '#fb7185', fontWeight: 700 }}>
                🔥 {econ.streetHeat}%
              </span>
            )}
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

      {/* Minimap: its own top-left slot, clear of the view ahead and of the right-hand buttons */}
      <div className="hud-left-stack ui-interactive">
        {estateTools && (
          <button type="button" aria-label="Minimap — open the map" title="Open the map" data-testid="estate-minimap" {...tapProps(() => onOpenLocations?.())}
            style={{ padding: 0, border: 'none', background: 'none', borderRadius: '50%', cursor: 'pointer' }}>
            <Minimap playerX={x} playerZ={z} rotationY={playerTransform.rotationY} size={miniSize} />
          </button>
        )}
        {!estateTools && <GeoMinimap playerX={x} playerZ={z} rotationY={playerTransform.rotationY} size={miniSize} onOpenMap={onOpenLocations} />}
      </div>

      <div className="hud-right-stack ui-interactive">
        {!vehicleOcc && <>
        <button
          type="button"
          className="glass-panel hud-route hud-route-start hud-spray"
          data-testid="spray-cash-button"
          title="Spray ₦1,000 Naira (Key: G)"
          {...tapProps(handleSpray)}
        >
          💸 Spray ₦1k
        </button>
        {armoryState.equippedWeapon !== 'none' && !vehicleOcc && (
          <div style={{ display: 'flex', gap: 6 }}>
            <button
              type="button"
              className="glass-panel hud-route"
              data-testid="fire-weapon-btn"
              style={{ minHeight: 44, padding: '6px 10px', color: '#f87171', fontWeight: 800, fontSize: '0.72rem', cursor: 'pointer' }}
              {...tapProps(() => {
                const r = armory.fireEquippedWeapon();
                if (!r.ok) {
                  setSprayToast({ ok: false, text: r.message });
                } else if (r.outcome === 'defended') {
                  setSprayToast({ ok: true, text: '🛡️ Threat neutralized! +20 ⭐ Clout' });
                } else if (r.outcome === 'robbery') {
                  setSprayToast({ ok: true, text: `💰 Street Hold-Up: +₦${(r.amount ?? 0).toLocaleString()} (+🔥 Heat)` });
                } else {
                  setSprayToast({ ok: true, text: '🔫 Shot fired!' });
                }
              })}
            >
              🔫 Fire / Defend
            </button>
            <button
              type="button"
              className="glass-panel hud-route"
              data-testid="robbery-action-btn"
              style={{ minHeight: 44, padding: '6px 10px', color: '#fbbf24', fontWeight: 800, fontSize: '0.72rem', cursor: 'pointer' }}
              {...tapProps(() => {
                const r = armory.executeRobberyAction('street-robbery');
                setSprayToast(
                  r.ok
                    ? { ok: true, text: `💰 Street Hold-Up! +₦${r.amount.toLocaleString()} (🔥 ${r.heat}%)` }
                    : { ok: false, text: r.message },
                );
              })}
            >
              💰 Street Hold-Up
            </button>
          </div>
        )}
        {estateTools && <BasketChip />}
        {estateTools && <JobTracker playerX={x} playerZ={z} onOpenJobs={onOpenJobs} />}
        {activeOp && (() => {
          const curObj = missions.currentObjective();
          const showConvoy = activeOp.id === 'fac_pol_escort' && convoyState.active;
          const convoyBadge = showConvoy
            ? convoyState.phase === 'holding'
              ? '⚠️ Convoy holding — regroup with Candidate!'
              : convoyState.phase === 'slowing'
                ? '⚠️ Slowing — stay close to Candidate'
                : convoyState.phase === 'arrived'
                  ? '✅ Candidate arrived — stop in escort bay'
                  : convoyState.phase === 'moving'
                    ? '🛡️ Escorting Candidate convoy'
                    : '🚘 Candidate waiting at staging'
            : null;
          return (
            <button
              type="button"
              className="glass-panel hud-route"
              data-testid="hud-active-op"
              style={{ minHeight: 44, padding: '6px 10px', textAlign: 'left', color: '#fcd34d', fontWeight: 700, fontSize: '0.72rem', display: 'flex', flexDirection: 'column', gap: 2 }}
              {...tapProps(onOpenJobs)}
            >
              <span>
                🎯 {activeOp.title}
                {curObj
                  ? ` · Step ${curObj.index + 1}/${curObj.total}: ${curObj.step.label}`
                  : ` · ${MISSION_DESTINATIONS[activeOp.targetPlaceId].label}`}
              </span>
              {convoyBadge && (
                <span
                  data-testid="hud-convoy-status"
                  style={{
                    fontSize: '0.66rem',
                    color: convoyState.phase === 'holding' ? '#fca5a5' : convoyState.phase === 'arrived' ? '#86efac' : '#fde68a',
                  }}
                >
                  {convoyBadge}
                </span>
              )}
              {mState.activeProgress?.carriedItem && (
                <span data-testid="hud-carried-item" style={{ fontSize: '0.66rem', color: '#86efac' }}>
                  📦 Carrying: {mState.activeProgress.carriedItem.label}
                </span>
              )}
            </button>
          );
        })()}
        {estateTools && <RouteTracker />}
        </>}
      </div>

      {sprayToast && (
        <div
          className="glass-panel"
          role="status"
          aria-live="polite"
          data-testid="spray-toast"
          style={{
            position: 'fixed',
            top: 102,
            left: '50%',
            transform: 'translateX(-50%)',
            padding: '7px 14px',
            borderRadius: 999,
            border: `1px solid ${sprayToast.ok ? 'rgba(74, 222, 128, 0.5)' : 'rgba(248, 113, 113, 0.5)'}`,
            background: 'rgba(9, 20, 15, 0.88)',
            color: sprayToast.ok ? '#86efac' : '#fca5a5',
            fontWeight: 700,
            fontSize: '0.84rem',
            pointerEvents: 'none',
            zIndex: 46,
          }}
        >
          {sprayToast.text}
        </div>
      )}

      {roadBanner && (
        <div
          className="glass-panel"
          role="status"
          aria-live="polite"
          data-testid="road-transition"
          style={{
            position: 'fixed',
            top: 64,
            left: '50%',
            transform: 'translateX(-50%)',
            padding: '8px 18px',
            borderRadius: 999,
            border: '1px solid rgba(0, 214, 125, 0.45)',
            background: 'rgba(9, 20, 15, 0.82)',
            color: '#fff',
            fontWeight: 800,
            fontSize: '0.92rem',
            letterSpacing: '0.02em',
            pointerEvents: 'none',
            zIndex: 45,
            boxShadow: '0 6px 20px rgba(0,0,0,0.35)',
          }}
        >
          {roadBanner}
        </div>
      )}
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
