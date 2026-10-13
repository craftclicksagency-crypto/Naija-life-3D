import React, { useEffect, useState } from 'react';
import { CharacterProfile } from '@naija-life/shared';
import { WalletApp } from './WalletApp';
import { JobsApp } from './JobsApp';
import { EventsApp } from './EventsApp';
import { HomeApp } from './HomeApp';
import { MessagesApp } from './MessagesApp';
import { ProfileApp } from './ProfileApp';
import { BagApp } from './BagApp';
import { WardrobeApp } from './WardrobeApp';
import { jobState, useEconomy } from '../../gameplay/demoEconomy';

interface PhoneShellProps {
  isOpen: boolean;
  onClose: () => void;
  profile: CharacterProfile;
  initialApp?: string | null;
}

export const PhoneShell: React.FC<PhoneShellProps> = ({
  isOpen,
  onClose,
  profile,
  initialApp = null,
}) => {
  const [activeApp, setActiveApp] = useState<string | null>(initialApp);
  const econ = useEconomy();
  // Open on the requested app each time the phone opens (it stays mounted while closed).
  useEffect(() => {
    if (isOpen) setActiveApp(initialApp);
  }, [isOpen, initialApp]);

  if (!isOpen) return null;

  const walletBalance = econ.balance;
  const job = jobState(econ);
  const jobBadge = job === 'accepted' || job === 'collected' ? 'Active' : job === 'delivered' ? 'Paid' : '1 Job';

  const appIcons = [
    { id: 'wallet', name: 'Wallet', icon: '💳', color: '#008751', badge: `₦${walletBalance >= 1000 ? (walletBalance / 1000).toFixed(0) + 'k' : walletBalance}` },
    { id: 'jobs', name: 'Jobs', icon: '💼', color: '#0284c7', badge: jobBadge },
    { id: 'bag', name: 'Bag', icon: '🎒', color: '#b45309' },
    { id: 'wardrobe', name: 'Wardrobe', icon: '👕', color: '#be185d' },
    { id: 'events', name: 'Events', icon: '🗓️', color: '#d97706', badge: 'Active' },
    { id: 'messages', name: 'Messages', icon: '💬', color: '#2563eb', badge: '1' },
    { id: 'home', name: 'Home', icon: '🏠', color: '#7c3aed' },
    { id: 'profile', name: 'Citizen ID', icon: '👤', color: '#059669' },
  ];

  return (
    <div className="smartphone-container">
      {/* 1. Phone Top Status Bar */}
      <div
        style={{
          padding: '8px 18px',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          fontSize: '0.68rem',
          color: '#cbd5e1',
          background: '#090d12',
          borderBottom: '1px solid rgba(255, 255, 255, 0.08)',
        }}
      >
        <span style={{ fontWeight: 700 }}>14:45</span>
        <div style={{ width: '80px', height: '14px', background: '#000', borderRadius: '10px' }} />
        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
          <span>DEMO · offline</span>
          <span>98% 🔋</span>
        </div>
      </div>

      {/* Demo notice: every app on this phone is simulated */}
      <div style={{ padding: '4px 12px', fontSize: '0.62rem', color: '#f5a623', background: 'rgba(245,166,35,0.08)', textAlign: 'center' }}>
        Demo phone · apps, jobs, messages and ₦ are simulated (fictional money)
      </div>

      {/* 2. Subheader / Navigation Bar */}
      <div
        style={{
          padding: '8px 14px',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          borderBottom: '1px solid var(--color-border)',
          background: 'rgba(14, 21, 30, 0.9)',
        }}
      >
        {activeApp ? (
          <button
            onClick={() => setActiveApp(null)}
            style={{
              background: 'none',
              border: 'none',
              color: '#00d67d',
              fontSize: '0.8rem',
              fontWeight: 700,
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: '4px',
              minHeight: 44,
              minWidth: 44,
              padding: '0 6px',
            }}
          >
            ← Apps
          </button>
        ) : (
          <span style={{ fontSize: '0.8rem', fontWeight: 700, color: '#fff' }}>AbujaOS 1.0</span>
        )}

        <button
          onClick={onClose}
          style={{
            background: 'none',
            border: 'none',
            color: 'var(--color-text-muted)',
            fontSize: '1.1rem',
            cursor: 'pointer',
            minHeight: 44,
            minWidth: 44,
          }}
          title="Close Phone"
          aria-label="Close phone"
        >
          ✕
        </button>
      </div>

      {/* 3. Screen Body */}
      <div style={{ flex: 1, padding: '14px', overflowY: 'auto', background: '#090d12' }}>
        {!activeApp ? (
          /* Home Screen App Grid */
          <div>
            <div style={{ textAlign: 'center', margin: '14px 0 24px 0' }}>
              <div style={{ fontSize: '0.74rem', color: '#00d67d', letterSpacing: '0.08em', fontWeight: 700 }}>
                WUSE 2 METRO
              </div>
              <div style={{ fontSize: '1.4rem', fontWeight: 800, color: '#fff' }}>Thursday, 14:45</div>
              <div style={{ fontSize: '0.74rem', color: 'var(--color-text-muted)' }}>Abuja 31°C Sunny</div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '16px' }}>
              {appIcons.map((app) => (
                <button
                  key={app.id}
                  onClick={() => setActiveApp(app.id)}
                  style={{
                    background: 'none',
                    border: 'none',
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    gap: '6px',
                    cursor: 'pointer',
                    position: 'relative',
                  }}
                >
                  <div
                    style={{
                      width: '54px',
                      height: '54px',
                      borderRadius: '16px',
                      background: app.color,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontSize: '1.5rem',
                      boxShadow: '0 4px 12px rgba(0,0,0,0.5)',
                    }}
                  >
                    {app.icon}
                  </div>
                  {app.badge && (
                    <span
                      style={{
                        position: 'absolute',
                        top: '-4px',
                        right: '8px',
                        background: '#00d67d',
                        color: '#000',
                        fontSize: '0.62rem',
                        fontWeight: 800,
                        padding: '1px 5px',
                        borderRadius: '8px',
                      }}
                    >
                      {app.badge}
                    </span>
                  )}
                  <span style={{ fontSize: '0.74rem', color: '#fff', fontWeight: 600 }}>
                    {app.name}
                  </span>
                </button>
              ))}
            </div>
          </div>
        ) : (
          /* Active App View */
          <div>
            {activeApp === 'wallet' && (
              <WalletApp />
            )}
            {activeApp === 'jobs' && (
              <JobsApp />
            )}
            {activeApp === 'bag' && <BagApp />}
            {activeApp === 'wardrobe' && <WardrobeApp />}
            {activeApp === 'events' && <EventsApp />}
            {activeApp === 'messages' && <MessagesApp />}
            {activeApp === 'home' && <HomeApp />}
            {activeApp === 'profile' && <ProfileApp profile={profile} />}
          </div>
        )}
      </div>

      {/* 4. Phone Bottom Home Indicator */}
      <div
        onClick={() => {
          if (activeApp) setActiveApp(null);
          else onClose();
        }}
        style={{
          height: '24px',
          background: '#090d12',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          cursor: 'pointer',
        }}
      >
        <div style={{ width: '90px', height: '4px', background: 'rgba(255,255,255,0.3)', borderRadius: '2px' }} />
      </div>
    </div>
  );
};
