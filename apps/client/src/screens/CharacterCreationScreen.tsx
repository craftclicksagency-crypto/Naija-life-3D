import React, { useState } from 'react';
import { Canvas } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import { GltfCharacter } from '../character/GltfCharacter';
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
  const [gender, setGender] = useState<'male' | 'female'>('male');
  const [skinTone] = useState('#4a2e1d');
  const [shirtColor, setShirtColor] = useState('#1e4620'); // Forest green matching Image 2
  const [denimShade] = useState('#1a2a46'); // Dark indigo matching Images 1 & 2
  const [culturalHeritage, setCulturalHeritage] = useState('Urban Contemporary');
  const [identityPrivacy, setIdentityPrivacy] = useState<'Public' | 'Friends Only' | 'Concealed'>('Public');

  // Melanin tone palette matching realistic Nigerian complexions
  const skinTones = [
    { label: 'Deep Cocoa', color: '#382015' },
    { label: 'Rich Espresso (Ref)', color: '#4a2e1d' },
    { label: 'Warm Bronze', color: '#653e28' },
    { label: 'Golden Caramel', color: '#825336' },
  ];

  // T-shirt colors matching everyday Abuja urban wear
  const shirtColors = [
    { label: 'Forest Green (Ref 2)', color: '#1e4620' },
    { label: 'Cream / Ecru (Ref 1)', color: '#ece5d8' },
    { label: 'Abuja White', color: '#f8fafc' },
    { label: 'Onyx Black', color: '#18181b' },
    { label: 'Sunset Rust', color: '#b45309' },
  ];

  const denimColors = [
    { label: 'Dark Indigo (Ref)', color: '#1a2a46' },
    { label: 'Washed Blue', color: '#254b77' },
    { label: 'Deep Raw Navy', color: '#111c30' },
  ];

  const handleGenderSwitch = (newGender: 'male' | 'female') => {
    setGender(newGender);
    if (newGender === 'female') {
      setName((n) => (n === 'Chidi Okonkwo' ? 'Amina Bello' : n));
      setShirtColor('#ece5d8'); // Cream t-shirt from Image 1
    } else {
      setName((n) => (n === 'Amina Bello' ? 'Chidi Okonkwo' : n));
      setShirtColor('#1e4620'); // Forest green from Image 2
    }
  };

  const handleFinish = (e: React.FormEvent) => {
    e.preventDefault();
    const profile: CharacterProfile = {
      id: 'char_' + Date.now(),
      accountId: 'acc_demo',
      displayName: name || (gender === 'female' ? 'Amina Bello' : 'Chidi Okonkwo'),
      appearance: {
        gender,
        skinTone,
        clothingColorTop: shirtColor,
        clothingColorBottom: denimShade,
        height: gender === 'female' ? 1.72 : 1.82,
      },
      isNpc: false,
      roleTitle: `${gender === 'female' ? 'Female' : 'Male'} Resident (${culturalHeritage})`,
    };

    onConfirmCharacter(profile);
  };

  return (
    <div className="fullscreen-screen">
      <div
        className="glass-panel"
        style={{
          width: '100%',
          maxWidth: '1020px',
          height: 'min(92vh, 800px)',
          display: 'grid',
          gridTemplateColumns: 'minmax(340px, 1.1fr) minmax(380px, 1.3fr)',
          overflow: 'hidden',
        }}
      >
        {/* Left Column: Real-time 3D Character Canvas */}
        <div
          style={{
            position: 'relative',
            background: 'radial-gradient(circle at center, #152232 0%, #080d14 100%)',
            borderRight: '1px solid var(--color-border)',
            display: 'flex',
            flexDirection: 'column',
          }}
        >
          <div style={{ position: 'absolute', top: '16px', left: '16px', zIndex: 10 }}>
            <span className="naija-badge">Realistic 3D Character Preview</span>
            <div style={{ fontSize: '0.72rem', color: 'var(--color-text-muted)', marginTop: '4px' }}>
              Drag to orbit avatar 360°
            </div>
          </div>

          <div style={{ flex: 1, width: '100%', height: '100%' }}>
            <Canvas
              camera={{ position: [0, 1.15, 3.1], fov: 40 }}
              gl={{ antialias: true }}
            >
              {/* Studio lighting reflecting warm Abuja daylight */}
              <ambientLight intensity={0.65} />
              <directionalLight position={[5, 8, 5]} intensity={1.5} color="#fff6e8" />
              <directionalLight position={[-5, 4, -5]} intensity={0.6} color="#7098c2" />
              <directionalLight position={[0, -2, 2]} intensity={0.2} color="#ffffff" />

              <GltfCharacter
                position={{ x: 0, y: 0, z: 0 }}
                rotationY={0}
                velocity={{ x: 0, y: 0, z: 0 }}
                animation="idle"
                displayName={name || 'Citizen'}
                isLocalPlayer={true}
                gender={gender}
                shirtColor={shirtColor}
                skinTone={skinTone}
                denimShade={denimShade}
              />

              <OrbitControls
                enableZoom={false}
                enablePan={false}
                minPolarAngle={Math.PI / 4}
                maxPolarAngle={Math.PI / 1.9}
                target={[0, 0.95, 0]}
              />
            </Canvas>
          </div>

          {/* Reference Attribution Banner */}
          <div
            style={{
              padding: '10px 14px',
              textAlign: 'center',
              fontSize: '0.72rem',
              color: '#00d67d',
              borderTop: '1px solid var(--color-border)',
              background: 'rgba(0,0,0,0.5)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '8px',
            }}
          >
            <span>✓ Modeled directly after Craftclicks realistic character photo references</span>
          </div>
        </div>

        {/* Right Column: Realistic Customizer Form */}
        <div style={{ padding: '24px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '16px' }}>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '4px' }}>
              <span className="adult-badge">18+ Citizen Registry</span>
              <span className="naija-badge">Wuse 2 District</span>
            </div>
            <h2 style={{ fontFamily: 'var(--font-display)', fontSize: '1.45rem', fontWeight: 800, color: '#fff' }}>
              Create Realistic Citizen
            </h2>
            <p style={{ fontSize: '0.78rem', color: 'var(--color-text-muted)' }}>
              Configure your Nigerian avatar using the authentic photo reference archetypes.
            </p>
          </div>

          <form onSubmit={handleFinish} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
            {/* 1. Base Model Selection with Photo Reference Cards */}
            <div>
              <label style={{ fontSize: '0.76rem', color: 'var(--color-text-muted)', display: 'block', marginBottom: '6px' }}>
                Select Base Reference Archetype
              </label>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                {/* Male Reference (Image 2) */}
                <div
                  onClick={() => handleGenderSwitch('male')}
                  style={{
                    background: gender === 'male' ? 'rgba(0, 135, 81, 0.25)' : 'rgba(255, 255, 255, 0.04)',
                    border: gender === 'male' ? '2px solid #00d67d' : '1px solid var(--color-border)',
                    borderRadius: '10px',
                    padding: '8px',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '10px',
                    transition: 'all 0.15s',
                  }}
                >
                  <img
                    src="/references/ref_character_male.jpg"
                    alt="Male Reference"
                    style={{
                      width: '46px',
                      height: '64px',
                      objectFit: 'cover',
                      borderRadius: '6px',
                      border: '1px solid rgba(255,255,255,0.2)',
                    }}
                  />
                  <div>
                    <div style={{ fontWeight: 700, fontSize: '0.82rem', color: '#fff' }}>Male Base</div>
                    <div style={{ fontSize: '0.68rem', color: '#00d67d' }}>Green Tee & Jeans</div>
                    <div style={{ fontSize: '0.62rem', color: 'var(--color-text-muted)' }}>Photo Ref 2</div>
                  </div>
                </div>

                {/* Female Reference (Image 1) */}
                <div
                  onClick={() => handleGenderSwitch('female')}
                  style={{
                    background: gender === 'female' ? 'rgba(0, 135, 81, 0.25)' : 'rgba(255, 255, 255, 0.04)',
                    border: gender === 'female' ? '2px solid #00d67d' : '1px solid var(--color-border)',
                    borderRadius: '10px',
                    padding: '8px',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '10px',
                    transition: 'all 0.15s',
                  }}
                >
                  <img
                    src="/references/ref_character_female.jpg"
                    alt="Female Reference"
                    style={{
                      width: '46px',
                      height: '64px',
                      objectFit: 'cover',
                      borderRadius: '6px',
                      border: '1px solid rgba(255,255,255,0.2)',
                    }}
                  />
                  <div>
                    <div style={{ fontWeight: 700, fontSize: '0.82rem', color: '#fff' }}>Female Base</div>
                    <div style={{ fontSize: '0.68rem', color: '#00d67d' }}>Cream Tee & Jeans</div>
                    <div style={{ fontSize: '0.62rem', color: 'var(--color-text-muted)' }}>Photo Ref 1</div>
                  </div>
                </div>
              </div>
            </div>

            {/* 2. Citizen Name */}
            <div>
              <label style={{ fontSize: '0.76rem', color: 'var(--color-text-muted)', display: 'block', marginBottom: '4px' }}>
                Citizen Full Name
              </label>
              <input
                className="form-input"
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Chidi Okonkwo / Amina Bello"
                required
              />
            </div>

            {/* Model Asset Info Banner */}
            <div
              style={{
                background: 'rgba(56, 189, 248, 0.1)',
                border: '1px solid rgba(56, 189, 248, 0.3)',
                borderRadius: '8px',
                padding: '8px 12px',
                fontSize: '0.72rem',
                color: '#38bdf8',
                display: 'flex',
                alignItems: 'center',
                gap: '8px',
              }}
            >
              <span>ℹ️</span>
              <span>
                <strong>Rigged Character Active:</strong> <code>9ja Life character test.glb</code> (65 joints, PBR textures). Embedded walk clip drives Walk &amp; Run; Idle is a stance derived from the same clip.
              </span>
            </div>

            {/* 3. Melanin Complexion (Disabled for static scan) */}
            <div style={{ opacity: 0.5 }}>
              <label style={{ fontSize: '0.76rem', color: 'var(--color-text-muted)', display: 'block', marginBottom: '6px' }}>
                Melanin Tone <span style={{ fontSize: '0.66rem', color: '#94a3b8' }}>(Preserved from 3D Model)</span>
              </label>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '8px' }}>
                {skinTones.map((st) => (
                  <button
                    key={st.color}
                    type="button"
                    disabled
                    style={{
                      height: '38px',
                      borderRadius: '8px',
                      background: st.color,
                      border: '1px solid rgba(255,255,255,0.1)',
                      cursor: 'not-allowed',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      color: '#fff',
                      fontSize: '0.72rem',
                      fontWeight: 700,
                    }}
                    title={st.label}
                  >
                    {skinTone === st.color ? '✓' : ''}
                  </button>
                ))}
              </div>
            </div>

            {/* 4. T-Shirt Color (Disabled for static scan) */}
            <div style={{ opacity: 0.5 }}>
              <label style={{ fontSize: '0.76rem', color: 'var(--color-text-muted)', display: 'block', marginBottom: '6px' }}>
                Crewneck T-Shirt Color <span style={{ fontSize: '0.66rem', color: '#94a3b8' }}>(Preserved from 3D Model)</span>
              </label>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, 1fr)', gap: '6px' }}>
                {shirtColors.map((sc) => (
                  <button
                    key={sc.color}
                    type="button"
                    disabled
                    style={{
                      height: '34px',
                      borderRadius: '6px',
                      background: sc.color,
                      border: '1px solid rgba(255,255,255,0.1)',
                      cursor: 'not-allowed',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      color: sc.color === '#ece5d8' || sc.color === '#f8fafc' ? '#000' : '#fff',
                      fontSize: '0.7rem',
                      fontWeight: 700,
                    }}
                    title={sc.label}
                  >
                    {shirtColor === sc.color ? '✓' : ''}
                  </button>
                ))}
              </div>
            </div>

            {/* 5. Denim Shade (Disabled for static scan) */}
            <div style={{ opacity: 0.5 }}>
              <label style={{ fontSize: '0.76rem', color: 'var(--color-text-muted)', display: 'block', marginBottom: '6px' }}>
                Denim Jeans Wash <span style={{ fontSize: '0.66rem', color: '#94a3b8' }}>(Preserved from 3D Model)</span>
              </label>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '6px' }}>
                {denimColors.map((dc) => (
                  <button
                    key={dc.color}
                    type="button"
                    disabled
                    style={{
                      padding: '8px',
                      borderRadius: '6px',
                      background: dc.color,
                      border: '1px solid rgba(255,255,255,0.1)',
                      color: '#fff',
                      fontSize: '0.72rem',
                      fontWeight: 600,
                      cursor: 'not-allowed',
                    }}
                    title={dc.label}
                  >
                    {dc.label}
                  </button>
                ))}
              </div>
            </div>

            {/* 6. Cultural Background & Identity */}
            <div>
              <label style={{ fontSize: '0.76rem', color: 'var(--color-text-muted)', display: 'block', marginBottom: '4px' }}>
                Cultural Heritage (Social Profile Identity)
              </label>
              <select
                className="form-input"
                value={culturalHeritage}
                onChange={(e) => setCulturalHeritage(e.target.value)}
                style={{ cursor: 'pointer' }}
              >
                <option value="Urban Contemporary">Urban Contemporary</option>
                <option value="Igbo Heritage">Igbo Heritage</option>
                <option value="Yoruba Heritage">Yoruba Heritage</option>
                <option value="Hausa Heritage">Hausa Heritage</option>
                <option value="Edo Heritage">Edo Heritage</option>
                <option value="Neutral / Cosmopolitan">Neutral / Cosmopolitan</option>
              </select>
            </div>

            {/* 7. Identity Privacy */}
            <div>
              <label style={{ fontSize: '0.76rem', color: 'var(--color-text-muted)', display: 'block', marginBottom: '6px' }}>
                Identity Privacy Control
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
            <div style={{ display: 'flex', gap: '10px', marginTop: '6px' }}>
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
