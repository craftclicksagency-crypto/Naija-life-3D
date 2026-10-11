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
  isPhoneOpen: boolean;
  isChatOpen: boolean;
  isStatsOpen?: boolean;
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
  isPhoneOpen,
  isChatOpen,
  isStatsOpen = true,
}) => {
  const [showLeaveConfirm, setShowLeaveConfirm] = useState(false);

  // Check if player is near Mama Chidi's Kiosk (approx x: 5.5, z: 2)
  const distToKiosk = Math.hypot(playerTransform.position.x - 5.5, playerTransform.position.z - 2);
  const isNearKiosk = distToKiosk < 3.2;

  return (
    <>
      {/* 1. Top Status & Navigation Bar */}
      <header
        className="glass-panel ui-interactive"
        style={{
          padding: '10px 16px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '12px',
        }}
      >
        {/* Brand & Citizen Status */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <h1 style={{ fontFamily: 'var(--font-display)', fontSize: '1.25rem', fontWeight: 800, color: '#ffffff' }}>
                Naija Life <span style={{ color: 'var(--color-naija-green-bright)' }}>3D</span>
              </h1>
              <span className="naija-badge">Wuse 2</span>
            </div>
            <p style={{ fontSize: '0.72rem', color: 'var(--color-text-muted)', marginTop: '2px' }}>
              {citizenName} • Resident
            </p>
          </div>
        </div>

        {/* Middle: Fictional Cash Balance */}
        <div
          onClick={onTogglePhone}
          style={{
            background: 'rgba(0, 135, 81, 0.25)',
            border: '1px solid rgba(0, 214, 125, 0.5)',
            padding: '6px 14px',
            borderRadius: '20px',
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
            cursor: 'pointer',
          }}
          title="Open Smartphone Wallet"
        >
          <span style={{ fontSize: '1rem' }}>💳</span>
          <div>
            <span style={{ fontSize: '0.64rem', color: '#a0dbbe', display: 'block', lineHeight: 1 }}>
              Fictional Wallet
            </span>
            <span style={{ fontSize: '1.05rem', fontWeight: 800, color: '#fff', fontFamily: 'var(--font-display)' }}>
              ₦{walletBalance.toLocaleString()}
            </span>
          </div>
        </div>

        {/* Right Action Icons & Leave World */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <button
            className="btn-icon"
            onClick={onTogglePhone}
            title="Open Smartphone (Wallet, Jobs, Events)"
            style={{ borderColor: isPhoneOpen ? '#00d67d' : undefined }}
          >
            📱
          </button>

          <button
            className="btn-icon"
            onClick={onToggleChat}
            title="Toggle Nearby Chat"
            style={{ borderColor: isChatOpen ? '#00d67d' : undefined }}
          >
            💬
          </button>

          <button
            className="btn-icon"
            onClick={onTogglePlayerCard}
            title="View Citizen Profile / Social Card"
          >
            👤
          </button>

          <button
            className="btn-icon"
            onClick={onToggleAdmin}
            title="Moderation Console (Developer 2 Review)"
          >
            🛡️
          </button>

          {onToggleStats && (
            <button
              className="btn-icon"
              onClick={onToggleStats}
              title="Toggle Dev Metrics"
              style={{ borderColor: isStatsOpen ? '#00d67d' : undefined }}
            >
              📊
            </button>
          )}

          <button
            className="btn-primary"
            onClick={onResetPosition}
            title="Reset position to spawn (Key: R)"
            style={{ padding: '6px 10px', fontSize: '0.75rem' }}
          >
            <span>↺</span>
            <span className="desktop-only">Reset</span>
          </button>

          <button
            className="btn-icon"
            onClick={onToggleSettings}
            title="Visual Quality Settings"
          >
            ⚙️
          </button>

          <button
            className="btn-icon"
            onClick={onToggleHelp}
            title="Controls & Guide"
          >
            ❓
          </button>

          {/* Explicit Leave World Button (Replaces "Quit") */}
          <button
            className="btn-danger"
            onClick={() => setShowLeaveConfirm(true)}
            title="Exit district simulation and return to main menu"
            style={{ padding: '6px 12px', fontSize: '0.78rem' }}
          >
            🚪 Leave World
          </button>
        </div>
      </header>

      {/* 2. Top-Right Minimap Radar & Objective Tracker */}
      <div
        className="ui-interactive"
        style={{
          position: 'absolute',
          top: '80px',
          right: '16px',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'flex-end',
          gap: '10px',
        }}
      >
        <Minimap
          playerX={playerTransform.position.x}
          playerZ={playerTransform.position.z}
          rotationY={playerTransform.rotationY}
        />

        {/* Objective Tracker */}
        <div
          className="glass-panel"
          style={{
            padding: '8px 12px',
            maxWidth: '220px',
            fontSize: '0.72rem',
          }}
        >
          <div style={{ fontWeight: 700, color: 'var(--color-naija-green-bright)', marginBottom: '2px' }}>
            📌 CURRENT GOAL
          </div>
          <div style={{ color: '#cbd5e1' }}>
            Explore Wuse 2 test strip, talk to Mama Chidi, or open Phone (📱) for gigs.
          </div>
        </div>
      </div>

      {/* 3. Contextual Interaction Prompt */}
      {isNearKiosk && (
        <div
          className="ui-interactive"
          style={{
            position: 'absolute',
            bottom: '120px',
            left: '50%',
            transform: 'translateX(-50%)',
            background: 'rgba(9, 13, 18, 0.92)',
            border: '2px solid #00d67d',
            borderRadius: '24px',
            padding: '8px 18px',
            color: '#fff',
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
            fontSize: '0.82rem',
            boxShadow: '0 8px 24px rgba(0, 214, 125, 0.4)',
            animation: 'pulse 1.5s infinite',
          }}
        >
          <span style={{ background: '#00d67d', color: '#000', fontWeight: 800, padding: '2px 6px', borderRadius: '4px', fontSize: '0.75rem' }}>
            E
          </span>
          <span>Talk with <b>Mama Chidi Provisions</b></span>
        </div>
      )}

      {/* 4. Leave World Confirmation Modal */}
      {showLeaveConfirm && (
        <div
          className="glass-panel ui-interactive"
          style={{
            position: 'absolute',
            top: '50%',
            left: '50%',
            transform: 'translate(-50%, -50%)',
            width: 'min(380px, calc(100vw - 32px))',
            padding: '24px',
            zIndex: 99,
            textAlign: 'center',
          }}
        >
          <div style={{ fontSize: '2rem', marginBottom: '8px' }}>🚪</div>
          <h3 style={{ fontSize: '1.2rem', fontWeight: 800, color: '#fff', marginBottom: '8px' }}>
            Leave World?
          </h3>
          <p style={{ fontSize: '0.82rem', color: 'var(--color-text-muted)', marginBottom: '18px' }}>
            In the prototype, leaving the world cleanly disconnects from the district and returns to the main menu. Local progress remains safe.
          </p>
          <div style={{ display: 'flex', gap: '10px' }}>
            <button
              className="btn-secondary"
              onClick={() => setShowLeaveConfirm(false)}
              style={{ flex: 1, padding: '10px' }}
            >
              Stay in Wuse 2
            </button>
            <button
              className="btn-danger"
              onClick={() => {
                setShowLeaveConfirm(false);
                onLeaveWorld();
              }}
              style={{ flex: 1, padding: '10px' }}
            >
              Confirm Leave
            </button>
          </div>
        </div>
      )}
    </>
  );
};
