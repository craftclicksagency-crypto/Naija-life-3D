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
import type { Wearer } from '../../wardrobe/WardrobeScreen';
import { jobState, useEconomy } from '../../gameplay/demoEconomy';
import { LocationsApp, type PhoneLocation } from './LocationsApp';
import { TravelApp } from './TravelApp';
import { RidesApp } from './RidesApp';
import { GarageApp } from './GarageApp';
import { DealershipApp } from './DealershipApp';
import { GistApp } from './GistApp';
import { NaijaBeatsApp } from './NaijaBeatsApp';
import { AsoRockApp } from './AsoRockApp';
import { LifeStyleApp } from './LifeStyleApp';

interface PhoneShellProps {
  isOpen: boolean;
  onClose: () => void;
  profile: CharacterProfile;
  initialApp?: string | null;
  /** Where the player is (Locations app). */
  here: PhoneLocation;
  /** Move to another Abuja district (free; Locations app). */
  onGoToDistrict: (districtId: string) => void;
  /** Open the full-screen map (optionally with a search). */
  onOpenMap: (query?: string) => void;
  onManageAccount: () => void;
  /** The player's character, for the wardrobe's preview. */
  wearer?: Wearer;
  username: string;
}

export const PhoneShell: React.FC<PhoneShellProps> = ({
  isOpen,
  onClose,
  profile,
  initialApp = null,
  here,
  onGoToDistrict,
  onOpenMap,
  onManageAccount,
  username,
  wearer,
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
    { id: 'locations', name: 'Locations', icon: '📍', color: '#dc2626' },
    { id: 'travel', name: 'Travel', icon: '✈️', color: '#0891b2' },
    { id: 'rides', name: 'Rides', icon: '🚖', color: '#16a34a' },
    { id: 'garage', name: 'My Cars', icon: '🚗', color: '#475569' },
    { id: 'dealer', name: 'Car Dealer', icon: '🚘', color: '#0f766e' },
    { id: 'wallet', name: 'Wallet', icon: '💳', color: '#008751', badge: `₦${walletBalance >= 1000 ? (walletBalance / 1000).toFixed(0) + 'k' : walletBalance}` },
    { id: 'jobs', name: 'Jobs', icon: '💼', color: '#0284c7', badge: jobBadge },
    { id: 'bag', name: 'Bag', icon: '🎒', color: '#b45309' },
    { id: 'clothes-shop', name: 'Clothes Shop', icon: '\u{1f6cd}\ufe0f', color: '#835522' },
    { id: 'wardrobe', name: 'Wardrobe', icon: '👕', color: '#be185d' },
    { id: 'gist', name: 'NaijaGist', icon: '📰', color: '#e11d48', badge: `${econ.gistFeed.length}` },
    { id: 'beats', name: 'NaijaBeats', icon: '🎵', color: '#10b981' },
    { id: 'asorock', name: 'Aso Rock', icon: '🏛️', color: '#047857' },
    { id: 'lifestyle', name: 'Life & Armory', icon: '💎', color: '#9d174d' },
    { id: 'events', name: 'Events', icon: '🗓️', color: '#d97706', badge: 'Active' },
    { id: 'messages', name: 'Messages', icon: '💬', color: '#2563eb', badge: '1' },
    { id: 'home', name: 'Home', icon: '🏠', color: '#7c3aed' },
    { id: 'profile', name: 'Citizen ID', icon: '👤', color: '#059669' },
  ];

  return (
    <div className="smartphone-container">
      {/* 1. Phone Top Status Bar (hidden on short landscape screens to give the apps room) */}
      <div
        className="phone-status"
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
          <span>Naija Mobile</span>
          <span>98% 🔋</span>
        </div>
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
      <div className="phone-body" style={{ flex: 1, overflowY: 'auto', background: '#090d12' }}>
        {!activeApp ? (
          /* Home Screen App Grid */
          <div>
            <div className="phone-clock">
              <div style={{ fontSize: '0.74rem', color: '#00d67d', letterSpacing: '0.08em', fontWeight: 700 }}>
                WUSE 2 METRO
              </div>
              <div className="phone-clock-time">Thursday, 14:45</div>
              <div style={{ fontSize: '0.74rem', color: 'var(--color-text-muted)' }}>Abuja 31°C Sunny</div>
            </div>

            <div className="phone-grid">
              {appIcons.map((app) => (
                <button
                  key={app.id}
                  onClick={() => setActiveApp(app.id)}
                  className="phone-app"
                >
                  <div className="phone-app-icon" style={{ background: app.color }}>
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
                  <span className="phone-app-name">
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
            {activeApp === 'wardrobe' && <WardrobeApp key="wardrobe" wearer={wearer} onClose={() => setActiveApp(null)} />}
            {activeApp === 'clothes-shop' && <WardrobeApp key="clothes-shop" wearer={wearer} startInShop onClose={() => setActiveApp(null)} />}
            {activeApp === 'gist' && <GistApp />}
            {activeApp === 'beats' && <NaijaBeatsApp />}
            {activeApp === 'asorock' && <AsoRockApp citizenName={profile.displayName} />}
            {activeApp === 'lifestyle' && <LifeStyleApp />}
            {activeApp === 'events' && <EventsApp />}
            {activeApp === 'messages' && <MessagesApp />}
            {activeApp === 'home' && <HomeApp />}
            {activeApp === 'profile' && <ProfileApp profile={profile} username={username} onManageAccount={onManageAccount} />}
            {activeApp === 'locations' && <LocationsApp here={here} onGoTo={onGoToDistrict} onOpenMap={onOpenMap} />}
            {activeApp === 'garage' && <GarageApp districtId={here.districtId} onOpenMap={() => onOpenMap()} onOpenDealer={() => setActiveApp('dealer')} />}
            {activeApp === 'dealer' && <DealershipApp onDone={() => setActiveApp('garage')} />}
            {activeApp === 'travel' && <TravelApp onOpenLocations={() => setActiveApp('locations')} />}
            {activeApp === 'rides' && <RidesApp onOpenMap={onOpenMap} />}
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
