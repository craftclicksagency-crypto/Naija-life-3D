import React, { useState } from 'react';
import { Minimap } from './Minimap';
import { PlayerTransform } from '@naija-life/shared';

interface InGameHUDProps {
  citizenName: string;
  walletBalance: number;
  playerTransform: PlayerTransform;
  onTogglePhone: () => void;
  onToggleChat: () => void;
  onTogglePlayerCard: () => void;
  onToggleAdmin: () => void;
  onToggleStats?: () => void;
  onToggleSettings: () => void;
  onToggleHelp: () => void;
  onResetPosition: () => void;
  onLeaveWorld: () => void;
  onToggleDevMode?: () => void;
  isPhoneOpen: boolean;
  isChatOpen: boolean;
  isStatsOpen?: boolean;
  /** When true dev toolbar is rendered; perf stats visible. */
  devMode?: boolean;
}

export const InGameHUD: React.FC<InGameHUDProps> = ({
  citizenName,
  walletBalance,
  playerTransform,
  onTogglePhone,
  onToggleChat,
  onTogglePlayerCard,
  onToggleAdmin,
  onToggleStats,
  onToggleSettings,
  onToggleHelp,
  onResetPosition,
  onLeaveWorld,
  onToggleDevMode,
  isPhoneOpen,
  isChatOpen,
  isStatsOpen = false,
  devMode = false,
}) => {
  const [showLeaveConfirm, setShowLeaveConfirm] = useState(false);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [isGoalCollapsed, setIsGoalCollapsed] = useState(false);

  // Proximity check: near Mama Chidi's Kiosk (x≈5.5, z≈2)
  const distToKiosk = Math.hypot(
    playerTransform.position.x - 5.5,
    playerTransform.position.z - 2,
  );
  const isNearKiosk = distToKiosk < 3.2;

  const isDevAllowed = import.meta.env.DEV;

  return (
    <>
      {/* ══════════════════════════════════════════════════
          1. SLIM GAME HEADER  (z-index 20, height 52px / 44px)
          ══════════════════════════════════════════════════ */}
      <header className="game-header">

        {/* Brand + citizen nameplate */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0, flexShrink: 1 }}>
          <div style={{ minWidth: 0, overflow: 'hidden' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px', whiteSpace: 'nowrap' }}>
              <span style={{
                fontFamily: 'var(--font-display)',
                fontSize: '1rem',
                fontWeight: 800,
                color: '#fff',
                letterSpacing: '-0.01em',
              }}>
                Naija Life <span style={{ color: 'var(--color-naija-green-bright)' }}>3D</span>
              </span>
              <span className="naija-badge desktop-only">Wuse 2</span>
            </div>
            <p style={{
              fontSize: '0.64rem',
              color: 'var(--color-text-muted)',
              marginTop: '1px',
              whiteSpace: 'nowrap',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              maxWidth: '120px',
            }}>
              {citizenName}
            </p>
          </div>
        </div>

        {/* Centre: wallet pill (clickable → phone) */}
        <div
          onClick={onTogglePhone}
          title="Open Wallet"
          style={{
            background: 'rgba(0,135,81,0.22)',
            border: '1px solid rgba(0,214,125,0.40)',
            padding: '3px 10px',
            borderRadius: '20px',
            display: 'flex',
            alignItems: 'center',
            gap: '6px',
            cursor: 'pointer',
            flexShrink: 0,
          }}
        >
          <span style={{ fontSize: '0.8rem' }}>💳</span>
          <div>
            <span style={{ fontSize: '0.54rem', color: '#99d9bc', display: 'block', lineHeight: 1 }}>
              Wallet
            </span>
            <span style={{ fontSize: '0.88rem', fontWeight: 800, color: '#fff', fontFamily: 'var(--font-display)' }}>
              ₦{walletBalance.toLocaleString()}
            </span>
          </div>
        </div>

        {/* Right: action icons row */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '5px', flexShrink: 0 }}>
          {/* Primary actions (Always visible on mobile & desktop) */}
          <button
            className="btn-icon"
            onClick={onTogglePhone}
            title="Smartphone (Wallet, Jobs, Events)"
            style={{ borderColor: isPhoneOpen ? '#00d67d' : undefined }}
          >📱</button>

          <button
            className="btn-icon"
            onClick={onToggleChat}
            title="Nearby Chat"
            style={{ borderColor: isChatOpen ? '#00d67d' : undefined }}
          >💬</button>

          {/* Desktop-only secondary header controls */}
          <button
            className="btn-icon desktop-only"
            onClick={onTogglePlayerCard}
            title="Citizen Card"
          >👤</button>

          <button
            className="btn-icon desktop-only"
            onClick={onToggleAdmin}
            title="Moderation Console"
          >🛡️</button>

          {devMode && onToggleStats && (
            <button
              className="btn-icon desktop-only"
              onClick={onToggleStats}
              title="Dev Metrics"
              style={{ borderColor: isStatsOpen ? '#f5a623' : undefined, fontSize: '0.75rem' }}
            >📊</button>
          )}

          <button
            className="btn-primary desktop-only"
            onClick={onResetPosition}
            title="Reset to spawn (R)"
            style={{ padding: '5px 9px', fontSize: '0.72rem', height: '34px' }}
          >
            <span>↺</span>
            <span>Reset</span>
          </button>

          <button
            className="btn-icon desktop-only"
            onClick={onToggleSettings}
            title="Graphics Settings"
          >⚙️</button>

          <button
            className="btn-icon desktop-only"
            onClick={onToggleHelp}
            title="Controls Guide"
          >❓</button>

          <button
            className="btn-danger desktop-only"
            onClick={() => setShowLeaveConfirm(true)}
            title="Return to main menu"
            style={{ padding: '5px 11px', fontSize: '0.75rem', height: '34px' }}
          >
            🚪 <span>Leave World</span>
          </button>

          {/* Mobile More Actions Menu Toggle (Packs all secondary tools cleanly) */}
          <button
            className="btn-icon mobile-only"
            onClick={() => setIsMobileMenuOpen((prev) => !prev)}
            title="More Options"
            style={{
              borderColor: isMobileMenuOpen ? '#00d67d' : undefined,
              background: isMobileMenuOpen ? 'rgba(0,214,125,0.2)' : undefined,
              fontWeight: 800,
            }}
          >
            ⋮
          </button>
        </div>
      </header>

      {/* ══════════════════════════════════════════════════
          1B. MOBILE COMPACT DROPDOWN MENU
          ══════════════════════════════════════════════════ */}
      {isMobileMenuOpen && (
        <div
          className="glass-panel ui-interactive"
          style={{
            position: 'absolute',
            top: 'calc(var(--safe-top) + var(--hud-top-height) + 6px)',
            right: 'calc(var(--safe-right) + 12px)',
            width: '210px',
            padding: '8px',
            display: 'flex',
            flexDirection: 'column',
            gap: '5px',
            zIndex: 25,
            boxShadow: '0 8px 30px rgba(0,0,0,0.85)',
            border: '1px solid rgba(0, 214, 125, 0.35)',
          }}
        >
          <div style={{ fontSize: '0.62rem', fontWeight: 800, color: 'var(--color-naija-green-bright)', padding: '2px 6px', letterSpacing: '0.06em' }}>
            QUICK ACTIONS
          </div>

          <button
            className="btn-secondary"
            onClick={() => { setIsMobileMenuOpen(false); onTogglePlayerCard(); }}
            style={{ width: '100%', justifyContent: 'flex-start', padding: '6px 10px', fontSize: '0.76rem' }}
          >
            👤 Citizen Profile
          </button>

          <button
            className="btn-secondary"
            onClick={() => { setIsMobileMenuOpen(false); onToggleSettings(); }}
            style={{ width: '100%', justifyContent: 'flex-start', padding: '6px 10px', fontSize: '0.76rem' }}
          >
            ⚙️ Graphics Settings
          </button>

          <button
            className="btn-secondary"
            onClick={() => { setIsMobileMenuOpen(false); onToggleHelp(); }}
            style={{ width: '100%', justifyContent: 'flex-start', padding: '6px 10px', fontSize: '0.76rem' }}
          >
            ❓ Controls Guide
          </button>

          <button
            className="btn-secondary"
            onClick={() => { setIsMobileMenuOpen(false); onResetPosition(); }}
            style={{ width: '100%', justifyContent: 'flex-start', padding: '6px 10px', fontSize: '0.76rem' }}
          >
            ↺ Reset Spawn
          </button>

          <button
            className="btn-secondary"
            onClick={() => { setIsMobileMenuOpen(false); onToggleAdmin(); }}
            style={{ width: '100%', justifyContent: 'flex-start', padding: '6px 10px', fontSize: '0.76rem' }}
          >
            🛡️ Moderation
          </button>

          {/* Mobile-accessible Development Controls (Disabled in production) */}
          {isDevAllowed && onToggleDevMode && (
            <button
              className="btn-secondary"
              onClick={() => { onToggleDevMode(); }}
              style={{
                width: '100%',
                justifyContent: 'flex-start',
                padding: '6px 10px',
                fontSize: '0.76rem',
                color: devMode ? '#00d67d' : '#f5a623',
                borderColor: devMode ? '#00d67d' : 'rgba(245,166,35,0.3)',
              }}
            >
              🛠️ {devMode ? 'Hide Dev Tools' : 'Show Dev Tools'}
            </button>
          )}

          {devMode && onToggleStats && (
            <button
              className="btn-secondary"
              onClick={() => { onToggleStats(); }}
              style={{
                width: '100%',
                justifyContent: 'flex-start',
                padding: '6px 10px',
                fontSize: '0.76rem',
                color: isStatsOpen ? '#00d67d' : undefined,
              }}
            >
              📊 {isStatsOpen ? 'Hide Perf Metrics' : 'Show Perf Metrics'}
            </button>
          )}

          <hr style={{ border: 'none', borderTop: '1px solid rgba(255,255,255,0.1)', margin: '4px 0' }} />

          <button
            className="btn-danger"
            onClick={() => { setIsMobileMenuOpen(false); setShowLeaveConfirm(true); }}
            style={{ width: '100%', justifyContent: 'flex-start', padding: '6px 10px', fontSize: '0.76rem' }}
          >
            🚪 Leave World
          </button>
        </div>
      )}

      {/* ══════════════════════════════════════════════════
          2. TOP-RIGHT: Minimap + Objective
             Anchored below header with collapsible goal
          ══════════════════════════════════════════════════ */}
      <div
        className="ui-interactive"
        style={{
          position: 'absolute',
          top: 'calc(var(--safe-top) + var(--hud-top-height) + 10px)',
          right: 'calc(var(--safe-right) + 14px)',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'flex-end',
          gap: '6px',
          zIndex: 15,
        }}
      >
        <Minimap
          playerX={playerTransform.position.x}
          playerZ={playerTransform.position.z}
          rotationY={playerTransform.rotationY}
        />

        {/* Collapsible objective tracker */}
        <div
          className="glass-panel"
          style={{
            padding: isGoalCollapsed ? '4px 8px' : '7px 11px',
            maxWidth: '190px',
            fontSize: '0.68rem',
            cursor: 'pointer',
            transition: 'all 0.2s',
          }}
          onClick={() => setIsGoalCollapsed((prev) => !prev)}
          title="Click to toggle goal view"
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '6px' }}>
            <span style={{ fontWeight: 700, color: 'var(--color-naija-green-bright)' }}>
              📌 GOAL
            </span>
            <span style={{ fontSize: '0.6rem', color: '#94a3b8' }}>
              {isGoalCollapsed ? '▶' : '▼'}
            </span>
          </div>
          {!isGoalCollapsed && (
            <div style={{ color: '#c5d4e0', lineHeight: 1.4, marginTop: '3px' }}>
              Explore Wuse 2 test strip, talk to Mama Chidi, or open&nbsp;📱 for gigs.
            </div>
          )}
        </div>
      </div>

      {/* ══════════════════════════════════════════════════
          3. Contextual interaction prompt (near kiosk)
          ══════════════════════════════════════════════════ */}
      {isNearKiosk && (
        <div
          className="ui-interactive"
          style={{
            position: 'absolute',
            bottom: '120px',
            left: '50%',
            transform: 'translateX(-50%)',
            background: 'rgba(8, 11, 15, 0.92)',
            border: '2px solid #00d67d',
            borderRadius: '24px',
            padding: '7px 17px',
            color: '#fff',
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
            fontSize: '0.8rem',
            animation: 'pulse 1.5s infinite',
            zIndex: 15,
          }}
        >
          <span style={{ background: '#00d67d', color: '#000', fontWeight: 800, padding: '2px 6px', borderRadius: '4px', fontSize: '0.72rem' }}>
            E
          </span>
          <span>Talk with <b>Mama Chidi Provisions</b></span>
        </div>
      )}

      {/* ══════════════════════════════════════════════════
          4. Leave World Confirmation
          ══════════════════════════════════════════════════ */}
      {showLeaveConfirm && (
        <div
          className="glass-panel ui-interactive"
          style={{
            position: 'absolute',
            top: '50%',
            left: '50%',
            transform: 'translate(-50%, -50%)',
            width: 'min(360px, calc(100vw - 32px))',
            padding: '22px',
            zIndex: 99,
            textAlign: 'center',
          }}
        >
          <div style={{ fontSize: '1.8rem', marginBottom: '8px' }}>🚪</div>
          <h3 style={{ fontSize: '1.15rem', fontWeight: 800, color: '#fff', marginBottom: '7px' }}>
            Leave World?
          </h3>
          <p style={{ fontSize: '0.78rem', color: 'var(--color-text-muted)', marginBottom: '16px', lineHeight: 1.5 }}>
            In the prototype, leaving disconnects cleanly from the district and returns to the main menu. Local progress is preserved.
          </p>
          <div style={{ display: 'flex', gap: '9px' }}>
            <button
              className="btn-secondary"
              onClick={() => setShowLeaveConfirm(false)}
              style={{ flex: 1, padding: '9px' }}
            >
              Stay in Wuse 2
            </button>
            <button
              className="btn-danger"
              onClick={() => { setShowLeaveConfirm(false); onLeaveWorld(); }}
              style={{ flex: 1, padding: '9px' }}
            >
              Confirm Leave
            </button>
          </div>
        </div>
      )}
    </>
  );
};
