import React from 'react';
import { CharacterProfile } from '@naija-life/shared';

interface ProfileAppProps {
  profile: CharacterProfile;
}

export const ProfileApp: React.FC<ProfileAppProps> = ({ profile }) => {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', color: '#fff', fontSize: '0.8rem' }}>
      <div style={{ marginBottom: '12px' }}>
        <h3 style={{ fontSize: '1rem', fontWeight: 700, color: '#00d67d' }}>Citizen ID Card</h3>
        <p style={{ fontSize: '0.7rem', color: 'var(--color-text-muted)' }}>
          Abuja Federal Capital Territory • Resident Profile
        </p>
      </div>

      <div
        style={{
          background: 'radial-gradient(circle at top right, rgba(0, 135, 81, 0.35), rgba(9, 13, 18, 0.95))',
          border: '1px solid var(--color-border-accent)',
          borderRadius: '14px',
          padding: '16px',
          display: 'flex',
          flexDirection: 'column',
          gap: '10px',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
          <img
            src={profile.roleTitle?.includes('Female') ? '/references/ref_character_female.jpg' : '/references/ref_character_male.jpg'}
            alt="Citizen Portrait"
            style={{
              width: '56px',
              height: '72px',
              borderRadius: '8px',
              objectFit: 'cover',
              border: '2px solid #00d67d',
              boxShadow: '0 4px 12px rgba(0,0,0,0.5)',
            }}
          />
          <div>
            <div style={{ fontWeight: 800, fontSize: '0.96rem' }}>{profile.displayName}</div>
            <div style={{ fontSize: '0.72rem', color: '#00d67d' }}>{profile.roleTitle || 'Wuse 2 Resident'}</div>
          </div>
        </div>

        <div style={{ borderTop: '1px solid rgba(255,255,255,0.1)', paddingTop: '10px', display: 'flex', flexDirection: 'column', gap: '6px', fontSize: '0.74rem' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between' }}>
            <span style={{ color: 'var(--color-text-muted)' }}>Citizen ID:</span>
            <span>{profile.id}</span>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between' }}>
            <span style={{ color: 'var(--color-text-muted)' }}>Account Tier:</span>
            <span className="adult-badge" style={{ fontSize: '0.66rem' }}>Verified 18+ Adult</span>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between' }}>
            <span style={{ color: 'var(--color-text-muted)' }}>Reputation:</span>
            <span style={{ color: '#00d67d', fontWeight: 700 }}>Good Standing (100)</span>
          </div>
        </div>
      </div>
    </div>
  );
};
