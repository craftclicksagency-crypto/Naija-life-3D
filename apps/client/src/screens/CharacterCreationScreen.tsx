import React, { useState } from 'react';
import { Canvas } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import {
  CAREER_PILLARS,
  roleTitleForPillar,
  type BodyTypeId,
  type CareerPillar,
  type CharacterLikeness,
  type CharacterProfile,
} from '@naija-life/shared';
import { GltfCharacter } from '../character/GltfCharacter';
import { BODY_TYPES } from '../character/bodyTypes';
import { FacePhotoStep } from '../likeness/FacePhotoStep';
import { CLOTH_COLOR_SWATCHES, MELANIN_SWATCHES, outfitStyleFor, starterOutfits } from '../wardrobe/catalogue';
import { OutfitCard } from '../wardrobe/OutfitCard';
import { economy } from '../gameplay/demoEconomy';

interface CharacterCreationScreenProps {
  onConfirmCharacter: (character: CharacterProfile) => void;
  onCancel: () => void;
}

/**
 * Character creation: body type (only models that exist are selectable), appearance
 * (preset, or an optional face photo for a likeness), starter outfit, name and privacy.
 */
export const CharacterCreationScreen: React.FC<CharacterCreationScreenProps> = ({ onConfirmCharacter, onCancel }) => {
  const [name, setName] = useState('Chidi Okonkwo');
  const [bodyTypeId, setBodyTypeId] = useState<BodyTypeId>('male');
  const [femaleVariant, setFemaleVariant] = useState<'muslim' | 'christian'>('muslim');
  const [skinTone, setSkinTone] = useState<string | null>(null);
  const [clothColor, setClothColor] = useState<string | null>(null);
  const [pillar, setPillar] = useState<CareerPillar>('celebrity');
  const [likeness, setLikeness] = useState<CharacterLikeness>({ mode: 'preset', status: 'none' });
  const starters = starterOutfits(bodyTypeId);
  const [starterId, setStarterId] = useState(starters[0]?.id ?? '');
  const [culturalHeritage, setCulturalHeritage] = useState('Prefer not to say');
  const [identityPrivacy, setIdentityPrivacy] = useState<'Public' | 'Friends Only' | 'Concealed'>('Public');
  const [bodyError, setBodyError] = useState<string | null>(null);

  const body = BODY_TYPES[bodyTypeId];

  const handleFinish = (e: React.FormEvent) => {
    e.preventDefault();
    // Without a generated likeness the preset model is used, and any photo is discarded here.
    const savedLikeness: CharacterLikeness = likeness.status === 'generated' ? likeness : { mode: 'preset', status: 'none' };
    const setup = economy.setupCharacter(bodyTypeId, starterId);
    if (!setup.ok) {
      setBodyError(setup.message);
      return;
    }
    const dynamicRole = economy.setPillar(pillar);
    economy.setSkinTone(skinTone);
    economy.setClothColor(clothColor);
    const style = outfitStyleFor(starterId);
    const resolvedAssetId =
      bodyTypeId === 'female'
        ? femaleVariant === 'christian' || starterId === 'f_starter_ankara'
          ? 'woman_ankara'
          : 'woman_muslim'
        : pillar === 'celebrity'
          ? 'musician_star'
          : pillar === 'mogul'
            ? 'business_mogul'
            : body.assetId;
    onConfirmCharacter({
      id: 'char_' + Date.now(),
      accountId: 'acc_demo',
      displayName: name.trim() || 'Citizen',
      appearance: {
        gender: bodyTypeId,
        skinTone: skinTone ?? MELANIN_SWATCHES[1].hex,
        clothingColorTop: clothColor ?? style.topColor,
        clothingColorBottom: style.bottomColor,
        height: bodyTypeId === 'female' ? 1.7 : 1.8,
        assetId: resolvedAssetId,
        likeness: savedLikeness,
        starterOutfitId: starterId,
      },
      isNpc: false,
      roleTitle: dynamicRole || roleTitleForPillar(pillar, economy.get().clout),
    });
  };

  const photoPending = likeness.mode === 'photo' && likeness.status === 'photo_only';

  return (
    <div className="fullscreen-screen">
      <div className="glass-panel creator-layout">
        {/* 3D preview of the model that will actually be played */}
        <div className="creator-preview">
          <div style={{ position: 'absolute', top: 12, left: 12, right: 12, zIndex: 10 }}>
            <span className="naija-badge">Current {body.label.toLowerCase()} model</span>
            <div className="creator-hint" style={{ marginTop: 4 }}>
              Drag to turn · the outfit shown is built into this model
            </div>
          </div>
          <div style={{ flex: 1, minHeight: 0 }}>
            <Canvas dpr={[1, 1.5]} camera={{ position: [0, 1.15, 3.1], fov: 40 }} gl={{ antialias: true }}>
              <ambientLight intensity={0.62} />
              <hemisphereLight args={['#dceaff', '#4c3f35', 0.55]} />
              <directionalLight position={[4, 7, 5]} intensity={1.45} color="#fff6e8" />
              <directionalLight position={[-4, 3.5, 2.5]} intensity={0.52} color="#dce8f8" />
              <directionalLight position={[-4, 4, -5]} intensity={0.55} color="#ffdcb8" />
              <GltfCharacter
                position={{ x: 0, y: 0, z: 0 }}
                rotationY={0}
                velocity={{ x: 0, y: 0, z: 0 }}
                animation="idle"
                displayName={name || 'Citizen'}
                isLocalPlayer={true}
                assetId={
                  bodyTypeId === 'female'
                    ? femaleVariant === 'christian' || starterId === 'f_starter_ankara'
                      ? 'woman_ankara'
                      : 'woman_muslim'
                    : pillar === 'celebrity'
                      ? 'musician_star'
                      : pillar === 'mogul'
                        ? 'business_mogul'
                        : body.assetId
                }
                gender={bodyTypeId}
                pillar={pillar}
                skinTone={skinTone}
                clothColor={clothColor}
                outfitId={starterId}
                shadesEquipped={pillar === 'celebrity'}
              />
              <OrbitControls enableZoom={false} enablePan={false} minPolarAngle={Math.PI / 4} maxPolarAngle={Math.PI / 1.9} target={[0, 0.95, 0]} />
            </Canvas>
          </div>
        </div>

        <form className="creator-form" onSubmit={handleFinish}>
          {/* the choices scroll; the Back / Continue bar sits below them and never covers a control */}
          <div className="creator-scroll">
          <div>
            <div style={{ display: 'flex', gap: 8, marginBottom: 4, flexWrap: 'wrap' }}>
              <span className="adult-badge">18+ Citizen Registry</span>
              <span className="naija-badge">Wuse 2 District</span>
            </div>
            <h2 className="creator-title">Create your citizen</h2>
          </div>

          {/* 1. Body type */}
          <section>
            <h3 className="creator-section">1 · Body type</h3>
            <div className="creator-grid-2">
              {(Object.values(BODY_TYPES)).map((bt) => {
                const ready = bt.status === 'ready';
                return (
                  <button
                    key={bt.id}
                    type="button"
                    className={`creator-choice${bodyTypeId === bt.id ? ' selected' : ''}${ready ? '' : ' unavailable'}`}
                    aria-disabled={!ready}
                    aria-pressed={bodyTypeId === bt.id}
                    onClick={() => {
                      // Unavailable body types are refused with a message, never swapped silently.
                      if (!ready) {
                        setBodyError(`${bt.label} can't be selected yet: no rigged ${bt.label.toLowerCase()} model has been supplied. Your selection is still ${body.label}.`);
                        return;
                      }
                      setBodyError(null);
                      setBodyTypeId(bt.id);
                      if (bt.id === 'female') {
                        setStarterId(femaleVariant === 'christian' ? 'f_starter_ankara' : 'f_starter_long');
                      } else {
                        setStarterId(starterOutfits(bt.id)[0]?.id ?? '');
                      }
                    }}
                  >
                    <strong>{bt.label}</strong>
                    <span className={ready ? 'creator-hint' : 'creator-unavailable'}>{ready ? 'Available' : bt.unavailableReason}</span>
                  </button>
                );
              })}
            </div>
            {bodyTypeId === 'female' && (
              <div style={{ marginTop: 10 }}>
                <div className="creator-hint" style={{ marginBottom: 6 }}>Female character style</div>
                <div className="creator-grid-2">
                  <button
                    type="button"
                    data-testid="female-variant-muslim"
                    className={`creator-choice${femaleVariant === 'muslim' ? ' selected' : ''}`}
                    aria-pressed={femaleVariant === 'muslim'}
                    onClick={() => {
                      setFemaleVariant('muslim');
                      if (starterId === 'f_starter_ankara') setStarterId('f_starter_long');
                    }}
                  >
                    <strong>Muslim</strong>
                    <span className="creator-hint">Emerald Grace · Modest gown &amp; hijab</span>
                  </button>
                  <button
                    type="button"
                    data-testid="female-variant-christian"
                    className={`creator-choice${femaleVariant === 'christian' ? ' selected' : ''}`}
                    aria-pressed={femaleVariant === 'christian'}
                    onClick={() => {
                      setFemaleVariant('christian');
                      setStarterId('f_starter_ankara');
                    }}
                  >
                    <strong>Christian</strong>
                    <span className="creator-hint">Regal Ankara Grace · Ankara &amp; gele</span>
                  </button>
                </div>
              </div>
            )}
            {bodyError && (
              <div className="creator-status warn" role="alert" style={{ marginTop: 8 }}>
                {bodyError}
              </div>
            )}
          </section>

          {/* 2. Appearance */}
          <section>
            <h3 className="creator-section">2 · Skin tone &amp; appearance</h3>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 12 }}>
              <button
                type="button"
                title="Original baked skin tone"
                aria-label="Skin tone: Original"
                aria-pressed={skinTone === null}
                onClick={() => setSkinTone(null)}
                style={{
                  minWidth: 44,
                  minHeight: 44,
                  padding: '0 8px',
                  borderRadius: 10,
                  background: 'rgba(255,255,255,0.08)',
                  color: '#fff',
                  fontSize: '0.68rem',
                  fontWeight: 700,
                  border: skinTone === null ? '3px solid #00d67d' : '2px solid rgba(255,255,255,0.22)',
                  cursor: 'pointer',
                }}
              >
                Auto
              </button>
              {MELANIN_SWATCHES.map((sw) => {
                const active = skinTone === sw.hex;
                return (
                  <button
                    key={sw.id}
                    type="button"
                    title={sw.label}
                    aria-label={`Skin tone: ${sw.label}`}
                    aria-pressed={active}
                    onClick={() => setSkinTone(sw.hex)}
                    style={{
                      minWidth: 44,
                      minHeight: 44,
                      borderRadius: 10,
                      background: sw.hex,
                      border: active ? '3px solid #00d67d' : '2px solid rgba(255,255,255,0.22)',
                      boxShadow: active ? '0 0 0 2px rgba(0,214,125,0.35)' : 'none',
                      cursor: 'pointer',
                    }}
                  />
                );
              })}
            </div>
            <div style={{ marginBottom: 12 }}>
              <div className="creator-hint" style={{ marginBottom: 6 }}>Outfit / cloth color</div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                {CLOTH_COLOR_SWATCHES.map((sw) => {
                  const active = clothColor === sw.hex;
                  return (
                    <button
                      key={sw.id}
                      type="button"
                      title={sw.label}
                      aria-label={`Cloth color: ${sw.label}`}
                      aria-pressed={active}
                      onClick={() => setClothColor(sw.hex)}
                      style={{
                        minWidth: 44,
                        minHeight: 44,
                        padding: sw.hex ? 0 : '0 8px',
                        borderRadius: 10,
                        background: sw.hex ?? 'rgba(255,255,255,0.08)',
                        color: '#fff',
                        fontSize: '0.66rem',
                        fontWeight: 700,
                        border: active ? '3px solid #00d67d' : '2px solid rgba(255,255,255,0.22)',
                        boxShadow: active ? '0 0 0 2px rgba(0,214,125,0.35)' : 'none',
                        cursor: 'pointer',
                      }}
                    >
                      {sw.hex ? '' : 'Orig'}
                    </button>
                  );
                })}
              </div>
            </div>
            {likeness.mode === 'photo' && (
              <p className="creator-hint" style={{ marginBottom: 8 }}>Likeness generation is unavailable, so you can always continue with the preset appearance.</p>
            )}
            <div className="creator-grid-2">
              <button
                type="button"
                className={`creator-choice${likeness.mode === 'preset' ? ' selected' : ''}`}
                aria-pressed={likeness.mode === 'preset'}
                onClick={() => setLikeness({ mode: 'preset', status: 'none' })}
              >
                <strong>Preset appearance</strong>
                <span className="creator-hint">Use the model as it is. No photo needed.</span>
              </button>
              <button
                type="button"
                className={`creator-choice${likeness.mode === 'photo' ? ' selected' : ''}`}
                aria-pressed={likeness.mode === 'photo'}
                onClick={() => setLikeness({ mode: 'photo', status: 'none' })}
              >
                <strong>Personalised likeness</strong>
                <span className="creator-hint">From a photo of your face (optional).</span>
              </button>
            </div>
            {likeness.mode === 'photo' && (
              <div style={{ marginTop: 10 }}>
                <FacePhotoStep bodyTypeId={bodyTypeId} onLikenessChange={setLikeness} />
              </div>
            )}
          </section>

          {/* 3. Starter outfit */}
          <section>
            <h3 className="creator-section">3 · Starter outfit</h3>
            <p className="creator-hint" style={{ marginBottom: 8 }}>
              You get all three for free. Pick one to wear now; change it or buy fresh drip anytime in the Wardrobe app.
            </p>
            <div className="creator-outfits">
              {starters.map((o) => (
                <OutfitCard
                  key={o.id}
                  outfit={o}
                  selected={starterId === o.id}
                  tag="Free"
                  onSelect={() => {
                    setStarterId(o.id);
                    if (bodyTypeId === 'female') {
                      setFemaleVariant(o.id === 'f_starter_ankara' ? 'christian' : 'muslim');
                    }
                  }}
                />
              ))}
            </div>
          </section>

          {/* 4. Starting Career Pillar */}
          <section>
            <h3 className="creator-section">4 · Career Power Pillar</h3>
            <div className="creator-grid-2">
              {(Object.values(CAREER_PILLARS)).map((cp) => (
                <button
                  key={cp.id}
                  type="button"
                  className={`creator-choice${pillar === cp.id ? ' selected' : ''}`}
                  aria-pressed={pillar === cp.id}
                  style={{ minHeight: 44 }}
                  onClick={() => setPillar(cp.id)}
                >
                  <strong>{cp.badge} {cp.label}</strong>
                  <span className="creator-hint">{cp.defaultRoleTitle}</span>
                </button>
              ))}
            </div>
          </section>

          {/* 5. Profile */}
          <section style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <h3 className="creator-section">5 · Profile</h3>
            <label className="creator-label">
              Citizen name
              <input className="form-input" type="text" value={name} maxLength={40} onChange={(e) => setName(e.target.value)} required />
            </label>
            <label className="creator-label">
              Cultural heritage (optional, profile only; never limits clothing)
              <select className="form-input" value={culturalHeritage} onChange={(e) => setCulturalHeritage(e.target.value)}>
                <option>Prefer not to say</option>
                <option>Urban Contemporary</option>
                <option>Igbo Heritage</option>
                <option>Yoruba Heritage</option>
                <option>Hausa Heritage</option>
                <option>Edo Heritage</option>
                <option>Neutral / Cosmopolitan</option>
              </select>
            </label>
            <div className="creator-label">
              Identity privacy
              <div className="creator-grid-3">
                {(['Public', 'Friends Only', 'Concealed'] as const).map((p) => (
                  <button
                    key={p}
                    type="button"
                    className={`creator-choice compact${identityPrivacy === p ? ' selected' : ''}`}
                    aria-pressed={identityPrivacy === p}
                    onClick={() => setIdentityPrivacy(p)}
                  >
                    {p}
                  </button>
                ))}
              </div>
            </div>
          </section>

          {photoPending && (
            <div className="creator-status warn">
              No likeness provider is connected, so you&apos;ll play with the preset appearance. Your photo is discarded when you continue.
            </div>
          )}
          </div>

          <div className="creator-actions">
            <button type="button" className="btn-secondary creator-btn" onClick={onCancel}>
              ← Back
            </button>
            <button type="submit" className="btn-primary creator-btn" style={{ flex: 2 }} disabled={body.status !== 'ready' || !starterId}>
              Continue to Enter World →
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
