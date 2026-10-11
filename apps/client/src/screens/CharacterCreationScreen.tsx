import React, { useState } from 'react';
import { Canvas } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import { CharacterView } from '../character/CharacterView';
import { CharacterProfile } from '@naija-life/shared';

interface CharacterCreationScreenProps {
  onConfirmCharacter: (character: CharacterProfile) => void;
  onCancel: () => void;
}

export const CharacterCreationScreen: React.FC<CharacterCreationScreenProps> = ({
  onConfirmCharacter,
  onCancel,
}) => {
  const [name, setName] = useState('Chidi Okonkwo');
  const [gender, setGender] = useState<'Male' | 'Female' | 'Non-Binary'>('Male');
  const [skinTone, setSkinTone] = useState('#4d2f1f');
  const [outfitStyle, setOutfitStyle] = useState('Ankara Tunic');
  const [headwear, setHeadwear] = useState('Traditional Fila');
  const [culturalHeritage, setCulturalHeritage] = useState('Urban Contemporary');
  const [identityPrivacy, setIdentityPrivacy] = useState<'Public' | 'Friends Only' | 'Concealed'>('Public');

  const skinTones = [
    { label: 'Deep Cocoa', color: '#382015' },
    { label: 'Rich Espresso', color: '#4d2f1f' },
    { label: 'Warm Bronze', color: '#6e442c' },
    { label: 'Golden Caramel', color: '#8a5937' },
  ];

  const culturalOptions = [
    'Urban Contemporary',
    'Igbo Heritage',
    'Yoruba Heritage',
    'Hausa Heritage',
    'Edo Heritage',
    'Neutral / Cosmopolitan',
  ];

  const handleFinish = (e: React.FormEvent) => {
    e.preventDefault();
    const profile: CharacterProfile = {
      id: 'char_' + Date.now(),
      accountId: 'acc_demo',
      displayName: name || 'Abuja Citizen',
      appearance: {
        skinTone,
        clothingColorTop: outfitStyle === 'Ankara Tunic' ? '#0a4d3c' : '#1f2a37',
        clothingColorBottom: '#1b2838',
        headwear: headwear === 'None' ? undefined : headwear,
        height: 1.8,
      },
      isNpc: false,
      roleTitle: `${culturalHeritage} Citizen`,
    };

    onConfirmCharacter(profile);
  };

  return (
    <div className="fullscreen-screen">
      <div
        className="glass-panel"
        style={{
          width: '100%',
          maxWidth: '920px',
          height: 'min(90vh, 760px)',
          display: 'grid',
          gridTemplateColumns: 'minmax(300px, 1fr) minmax(360px, 1.2fr)',
          overflow: 'hidden',
        }}
      >
        {/* Left Column: 3D Character Preview */}
        <div
          style={{
            position: 'relative',
            background: 'radial-gradient(circle at center, #14202e 0%, #090e14 100%)',
            borderRight: '1px solid var(--color-border)',
            display: 'flex',
            flexDirection: 'column',
          }}
        >
          <div style={{ position: 'absolute', top: '16px', left: '16px', zIndex: 10 }}>
            <span className="naija-badge">3D Character Preview</span>
            <div style={{ fontSize: '0.72rem', color: 'var(--color-text-muted)', marginTop: '4px' }}>
              Drag to rotate avatar
            </div>
          </div>

          <div style={{ flex: 1, width: '100%', height: '100%' }}>
            <Canvas
              camera={{ position: [0, 1.2, 3.2], fov: 42 }}
              gl={{ antialias: true }}
            >
              <ambientLight intensity={0.6} />
              <directionalLight position={[5, 8, 5]} intensity={1.5} color="#fff6e8" />
              <directionalLight position={[-5, 4, -5]} intensity={0.5} color="#7098c2" />

              <CharacterView
                position={{ x: 0, y: 0, z: 0 }}
                rotationY={0}
                velocity={{ x: 0, y: 0, z: 0 }}
                animation="idle"
                displayName={name || 'Citizen'}
                isLocalPlayer={true}
              />

              <OrbitControls
                enableZoom={false}
                enablePan={false}
                minPolarAngle={Math.PI / 4}
                maxPolarAngle={Math.PI / 2}
                target={[0, 1.0, 0]}
              />
            </Canvas>
          </div>

          <div
            style={{
              padding: '12px',
              textAlign: 'center',
              fontSize: '0.72rem',
              color: '#f5a623',
              borderTop: '1px solid var(--color-border)',
              background: 'rgba(0,0,0,0.4)',
            }}
          >
            ⚠️ Articulated mannequin placeholder with Ankara styling (Realistic 3D models in later milestone).
          </div>
        </div>

        {/* Right Column: Customization Form */}
        <div style={{ padding: '24px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '16px' }}>
          <div>
            <h2 style={{ fontFamily: 'var(--font-display)', fontSize: '1.4rem', fontWeight: 800, color: '#fff' }}>
              Create Your Citizen
            </h2>
            <p style={{ fontSize: '0.8rem', color: 'var(--color-text-muted)' }}>
              Configure your appearance and social identity for Wuse 2, Abuja.
            </p>
          </div>

          <form onSubmit={handleFinish} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
            {/* Citizen Name */}
            <div>
              <label style={{ fontSize: '0.76rem', color: 'var(--color-text-muted)', display: 'block', marginBottom: '4px' }}>
                Full Name
              </label>
              <input
                className="form-input"
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
              />
            </div>

            {/* Gender Identity */}
            <div>
              <label style={{ fontSize: '0.76rem', color: 'var(--color-text-muted)', display: 'block', marginBottom: '6px' }}>
                Gender Identity
              </label>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '6px' }}>
                {(['Male', 'Female', 'Non-Binary'] as const).map((g) => (
                  <button
                    key={g}
                    type="button"
                    onClick={() => setGender(g)}
                    style={{
                      padding: '8px',
                      borderRadius: '6px',
                      border: gender === g ? '2px solid #00d67d' : '1px solid var(--color-border)',
                      background: gender === g ? 'rgba(0, 214, 125, 0.2)' : 'rgba(255, 255, 255, 0.05)',
                      color: '#fff',
                      fontSize: '0.78rem',
                      fontWeight: 600,
                      cursor: 'pointer',
                    }}
                  >
                    {g}
                  </button>
                ))}
              </div>
            </div>

            {/* Skin Tone */}
            <div>
              <label style={{ fontSize: '0.76rem', color: 'var(--color-text-muted)', display: 'block', marginBottom: '6px' }}>
                Melanin Tone
              </label>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '8px' }}>
                {skinTones.map((st) => (
                  <button
                    key={st.color}
                    type="button"
                    onClick={() => setSkinTone(st.color)}
                    style={{
                      height: '38px',
                      borderRadius: '8px',
                      background: st.color,
                      border: skinTone === st.color ? '3px solid #00d67d' : '1px solid rgba(255,255,255,0.2)',
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      color: '#fff',
                      fontSize: '0.68rem',
                      fontWeight: 700,
                      textShadow: '0 1px 3px rgba(0,0,0,0.8)',
                    }}
                  >
                    {skinTone === st.color ? '✓' : ''}
                  </button>
                ))}
              </div>
            </div>

            {/* Outfit Style & Headwear */}
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
              <div>
                <label style={{ fontSize: '0.76rem', color: 'var(--color-text-muted)', display: 'block', marginBottom: '4px' }}>
                  Clothing Attire
                </label>
                <select
                  className="form-input"
                  value={outfitStyle}
                  onChange={(e) => setOutfitStyle(e.target.value)}
                  style={{ cursor: 'pointer' }}
                >
                  <option value="Ankara Tunic">Ankara Print Tunic</option>
                  <option value="Urban Streetwear">Urban Streetwear</option>
                  <option value="Casual Agbada">Casual Agbada</option>
                </select>
              </div>

              <div>
                <label style={{ fontSize: '0.76rem', color: 'var(--color-text-muted)', display: 'block', marginBottom: '4px' }}>
                  Headwear
                </label>
                <select
                  className="form-input"
                  value={headwear}
                  onChange={(e) => setHeadwear(e.target.value)}
                  style={{ cursor: 'pointer' }}
                >
                  <option value="Traditional Fila">Traditional Fila Cap</option>
                  <option value="Modern Cap">Baseball Cap</option>
                  <option value="None">None</option>
                </select>
              </div>
            </div>

            {/* Cultural Identity (Specification requirement: does not affect morality or eligibility) */}
            <div>
              <label style={{ fontSize: '0.76rem', color: 'var(--color-text-muted)', display: 'block', marginBottom: '4px' }}>
                Cultural Heritage (Optional Social Identity)
              </label>
              <select
                className="form-input"
                value={culturalHeritage}
                onChange={(e) => setCulturalHeritage(e.target.value)}
                style={{ cursor: 'pointer' }}
              >
                {culturalOptions.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
              <span style={{ fontSize: '0.7rem', color: 'var(--color-text-muted)', marginTop: '2px', display: 'block' }}>
                Identity choices do not alter abilities, morality, or career access.
              </span>
            </div>

            {/* Identity Visibility Control */}
            <div>
              <label style={{ fontSize: '0.76rem', color: 'var(--color-text-muted)', display: 'block', marginBottom: '6px' }}>
                Profile Identity Privacy
              </label>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '6px' }}>
                {(['Public', 'Friends Only', 'Concealed'] as const).map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => setIdentityPrivacy(p)}
                    style={{
                      padding: '6px',
                      borderRadius: '6px',
                      border: identityPrivacy === p ? '2px solid #00d67d' : '1px solid var(--color-border)',
                      background: identityPrivacy === p ? 'rgba(0, 214, 125, 0.2)' : 'rgba(255, 255, 255, 0.05)',
                      color: '#fff',
                      fontSize: '0.74rem',
                      fontWeight: 600,
                      cursor: 'pointer',
                    }}
                  >
                    {p}
                  </button>
                ))}
              </div>
            </div>

            {/* Actions */}
            <div style={{ display: 'flex', gap: '10px', marginTop: '8px' }}>
              <button
                type="button"
                className="btn-secondary"
                onClick={onCancel}
                style={{ flex: 1 }}
              >
                ← Back
              </button>
              <button
                type="submit"
                className="btn-primary"
                style={{ flex: 2, padding: '12px' }}
              >
                Confirm Citizen & Enter Abuja →
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
};
