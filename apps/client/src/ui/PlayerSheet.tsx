import React, { useEffect, useRef } from 'react';
import { CAREER_PILLARS, roleTitleForPillar, type CharacterProfile } from '@naija-life/shared';
import { useEconomy } from '../gameplay/demoEconomy';
import type { GraphicsSettings } from '../types';
import { ProfileApp } from './phone/ProfileApp';
import { BagApp } from './phone/BagApp';
import { SettingsBody } from './SettingsBody';

export type PlayerSheetTab = 'profile' | 'bag' | 'settings';

/** Only tabs for systems that exist. Needs, skills and people get a tab when the game has them. */
const TABS: { id: PlayerSheetTab; label: string; icon: string }[] = [
  { id: 'profile', label: 'Profile', icon: '🪪' },
  { id: 'bag', label: 'Bag', icon: '🎒' },
  { id: 'settings', label: 'Settings', icon: '⚙️' },
];

interface PlayerSheetProps {
  tab: PlayerSheetTab | null;
  onTab: (tab: PlayerSheetTab) => void;
  onClose: () => void;
  profile: CharacterProfile;
  username: string;
  onManageAccount: () => void;
  settings: GraphicsSettings;
  onUpdateSettings: (s: GraphicsSettings) => void;
}

/**
 * The player sheet (design system, 16 Dec 2026): you at the top, tab chips below, and the existing Citizen ID,
 * Bag and Settings screens as the tabs. A bottom sheet on portrait phones, a side panel elsewhere.
 */
export const PlayerSheet: React.FC<PlayerSheetProps> = ({ tab, onTab, onClose, profile, username, onManageAccount, settings, onUpdateSettings }) => {
  const econ = useEconomy();
  const closeRef = useRef<HTMLButtonElement>(null);
  const open = tab !== null;
  useEffect(() => { if (open) closeRef.current?.focus(); }, [open]);
  if (!tab) return null;

  const pillar = CAREER_PILLARS[econ.pillar] ?? CAREER_PILLARS.celebrity;
  const portrait = profile.appearance?.gender === 'female' ? '/references/ref_character_female.jpg' : '/references/ref_character_male.jpg';

  const onTabKey = (e: React.KeyboardEvent) => {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
    const i = TABS.findIndex((t) => t.id === tab);
    const next = TABS[(i + (e.key === 'ArrowRight' ? 1 : TABS.length - 1)) % TABS.length];
    onTab(next.id);
    document.getElementById(`player-tab-${next.id}`)?.focus();
  };

  return (
    <div className="player-sheet-backdrop ui-interactive" onClick={onClose}>
      <section className="glass-panel player-sheet" role="dialog" aria-modal="true" aria-label="Your profile" onClick={(e) => e.stopPropagation()}>
        <div className="player-sheet-grab" aria-hidden />
        <header className="player-sheet-head">
          <img className="player-sheet-avatar" src={portrait} alt="" />
          <div className="player-sheet-who">
            <div className="player-sheet-name">{profile.displayName}</div>
            <div className="player-sheet-role">{pillar.badge} {roleTitleForPillar(econ.pillar, econ.clout)}</div>
          </div>
          <div className="player-sheet-stats">
            <span title="Wallet">₦{econ.balance.toLocaleString()}</span>
            <span title="Clout" style={{ color: '#fcd34d' }}>⭐ {econ.clout}</span>
          </div>
          <button ref={closeRef} type="button" className="ds-close" onClick={onClose} aria-label="Close profile">✕</button>
        </header>
        <div className="ds-chips" role="tablist" aria-label="Profile sections" onKeyDown={onTabKey}>
          {TABS.map((t) => (
            <button
              key={t.id}
              id={`player-tab-${t.id}`}
              type="button"
              role="tab"
              aria-selected={tab === t.id}
              aria-controls="player-sheet-panel"
              tabIndex={tab === t.id ? 0 : -1}
              className={`ds-chip${tab === t.id ? ' on' : ''}`}
              onClick={() => onTab(t.id)}
            >
              <span aria-hidden>{t.icon}</span> {t.label}
            </button>
          ))}
        </div>
        <div className="player-sheet-body" id="player-sheet-panel" role="tabpanel" aria-labelledby={`player-tab-${tab}`}>
          {tab === 'profile' && <ProfileApp profile={profile} username={username} onManageAccount={onManageAccount} />}
          {tab === 'bag' && <BagApp />}
          {tab === 'settings' && <SettingsBody settings={settings} onUpdateSettings={onUpdateSettings} />}
        </div>
      </section>
    </div>
  );
};
