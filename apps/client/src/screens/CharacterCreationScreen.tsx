import { CharacterAppearanceContext } from '../character/CharacterAppearance';
import React, { useState } from 'react';
import { Canvas } from '@react-three/fiber';
import { OrbitControls, Shadow } from '@react-three/drei';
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
import { MELANIN_SWATCHES, outfitStyleFor, starterOutfits } from '../wardrobe/catalogue';
import { STARTER_MODELS, CHARACTER_ASSETS, isChild } from '../character/config/characterAssets';
import './citizenStudio.css';
import { economy } from '../gameplay/demoEconomy';

interface CharacterCreationScreenProps {
  accountId: string;
  defaultName: string;
  ageRestricted?: boolean;
  editing?: CharacterProfile | null;
  onConfirmCharacter: (character: CharacterProfile) => void;
  onCancel: () => void;
}

const CAREER_CHARACTERS: Record<CareerPillar, Record<BodyTypeId, string>> = {
  celebrity: { male: 'm_starter_casual', female: 'f_starter_zara' },
  politician: { male: 'm_starter_ankara', female: 'f_starter_ankara' },
  mogul: { male: 'm_starter_kaftan', female: 'f_starter_long' },
  cartel: { male: 'm_starter_street_guy', female: 'f_starter_casual' },
  security: { male: 'm_starter_rider', female: 'f_starter_amara' },
};

/**
 * Story careers preview a suggested character. The player can change that choice
 * on the Character step before entering the city.
 */
export const CharacterCreationScreen: React.FC<CharacterCreationScreenProps> = ({ accountId, defaultName, ageRestricted = false, editing, onConfirmCharacter, onCancel }) => {
  const [name, setName] = useState(editing?.displayName ?? '');
  const [bodyTypeId, setBodyTypeId] = useState<BodyTypeId>(editing?.appearance.gender ?? 'male');
  const [skinTone, setSkinTone] = useState<string | null>(editing?.appearance.skinTone ?? null);
  const [tab, setTab] = useState(editing || ageRestricted ? 'Character' : 'Career');
  const [scanning, setScanning] = useState(false);
  const content = React.useRef<HTMLDivElement>(null);
  React.useLayoutEffect(() => { if (content.current) content.current.scrollTop = 0; }, [tab]);
  const [pillar, setPillar] = useState<CareerPillar>(editing ? economy.get().pillar : 'celebrity');
  const [likeness, setLikeness] = useState<CharacterLikeness>(editing?.appearance.likeness ?? { mode: 'preset', status: 'none' });
  const starters = starterOutfits(bodyTypeId, true);
  const [choices, setChoices] = useState<Partial<Record<BodyTypeId, string>>>(() => {
    if (!editing) return {};
    const selected = starterOutfits(bodyTypeId, true).find(outfit => STARTER_MODELS[outfit.id] === editing.appearance.assetId);
    return selected ? { [bodyTypeId]: selected.id } : {};
  });
  const suggestedId = ageRestricted ? starters.find(outfit => isChild(STARTER_MODELS[outfit.id]))!.id : CAREER_CHARACTERS[pillar][bodyTypeId];
  const starterId = choices[bodyTypeId] ?? suggestedId;
  const careerStep = tab === 'Career';
  const previewId = careerStep ? suggestedId : starterId;
  const [bodyError, setBodyError] = useState<string | null>(null);

  const body = BODY_TYPES[bodyTypeId];
  const look = starters.find(o => o.id === previewId)!;
  const previewAssetId = STARTER_MODELS[previewId];
  const resolvedAssetId = STARTER_MODELS[starterId];
  const child = isChild(resolvedAssetId);
  const restricted = ageRestricted || child;
  const steps = ageRestricted ? ['Character', 'Profile'] : child ? ['Career', 'Character', 'Profile'] : ['Career', 'Character', 'Face', 'Profile'];
  const step = steps.indexOf(tab);
  const finalStep = tab === 'Profile';
  const starterName = child ? look.name.replace(/ \(\d+\)$/, '') : defaultName;
  const citizenName = name.trim() || starterName;

  function selectCareer(next: CareerPillar) {
    if (next === pillar) return;
    setPillar(next);
    setChoices({});
    setBodyError(null);
  }

  const handleFinish = (e: React.FormEvent) => {
    e.preventDefault();
    if (scanning) return;
    if (!finalStep) {
      setTab(steps[step + 1]);
      return;
    }
    const dynamicRole = restricted ? 'Explorer' : economy.setPillar(pillar);
    // Without a generated likeness the preset model is used, and any photo is discarded here.
    const savedLikeness: CharacterLikeness = !restricted && resolvedAssetId !== 'red_rider' && likeness.status === 'generated'
      ? likeness : { mode: 'preset', status: 'none' };
    const setup = restricted || editing?.appearance.gender === bodyTypeId ? { ok: true as const } : economy.setupCharacter(bodyTypeId);
    if (!setup.ok) {
      setBodyError(setup.message);
      return;
    }

    if (!restricted) {
      economy.setSkinTone(skinTone);
      economy.setClothColor(null);
    }
    const style = outfitStyleFor(starterId);
    onConfirmCharacter({
      id: editing?.id ?? 'char_' + Date.now(),
      accountId,
      displayName: citizenName,
      appearance: {
        gender: bodyTypeId,
        skinTone: skinTone ?? MELANIN_SWATCHES[1].hex,
        clothingColorTop: style.topColor,
        clothingColorBottom: style.bottomColor,
        height: child ? CHARACTER_ASSETS[resolvedAssetId].scale[1] * 1.9 : bodyTypeId === 'female' ? 1.7 : 1.8,
        assetId: resolvedAssetId,
        likeness: savedLikeness,
        starterOutfitId: starterId,
      },
      isNpc: false,
      roleTitle: dynamicRole || roleTitleForPillar(pillar, economy.get().clout),
    });
  };


  return (
    <main className="citizen-studio">
      <div className="studio-stage">
        <div className="studio-mark"><i /> NAIJA LIFE</div>
        <span className="studio-turn" aria-hidden="true">360&deg;</span>
        <div className="studio-model" role="group" aria-label={`${look.name} character preview`}>
          <Canvas dpr={[1, 1.5]} camera={{ position: [0, 1.03, 3.08], fov: 40 }} gl={{ antialias: true, alpha: true }}>
            <ambientLight intensity={0.75} />
            <hemisphereLight args={['#fff8ed', '#745c46', 0.85]} />
              <directionalLight position={[4, 7, 5]} intensity={1.45} color="#fff6e8" />
              <directionalLight position={[-4, 3.5, 2.5]} intensity={0.52} color="#dce8f8" />
              <directionalLight position={[-4, 4, -5]} intensity={0.55} color="#ffdcb8" />
              <Shadow position={[0, 0.006, 0]} scale={[1.1, 0.56, 1]} opacity={0.72} color="#261b11" />
              <CharacterAppearanceContext.Provider value={{likeness: careerStep || restricted || previewAssetId === 'red_rider' ? undefined : likeness}}>
              <GltfCharacter
                position={{ x: 0, y: 0, z: 0 }}
                rotationY={0}
                velocity={{ x: 0, y: 0, z: 0 }}
                animation="idle"
                displayName={citizenName}
                isLocalPlayer={!restricted}
                assetId={previewAssetId}
                gender={bodyTypeId}
                pillar={pillar}
                skinTone={skinTone}
                clothColor={null}
                outfitId={previewId}
                shadesEquipped={false}
              />
              </CharacterAppearanceContext.Provider>
              <OrbitControls enableZoom minDistance={tab==='Face'?.62:2.95} maxDistance={tab==='Face'?1.05:3.6} enablePan={false} minPolarAngle={Math.PI / 2.2} maxPolarAngle={Math.PI / 1.9} target={[0, tab==='Face'?1.62:.91, 0]} />
          </Canvas>
        </div>
        <span className="studio-hint">Drag to rotate</span>
      </div>
      <form className="studio-panel" onSubmit={handleFinish}>
        <header><div><small>CITIZEN REGISTRY</small><h2>{editing ? 'Manage your citizen' : 'Create your citizen'}</h2></div></header>
        <nav aria-label="Citizen settings">
          {steps.map((item,index) => (
            <button type="button" key={item} disabled={scanning || index > step} aria-pressed={tab === item} onClick={() => setTab(item)}>{index + 1}{' '}{item}</button>
          ))}
        </nav>
        <div className="studio-content" ref={content}>
          {tab === 'Character' && <>
            <div className="studio-switch">
              {Object.values(BODY_TYPES).map(bt => (
                <button key={bt.id} type="button" disabled={bt.status !== 'ready'} aria-pressed={bodyTypeId === bt.id}
                  onClick={() => {
                    if (bt.id === bodyTypeId) return;
                    setBodyError(null);
                    setBodyTypeId(bt.id);
                  }}>{bt.id === 'male' ? 'Boys & men' : 'Girls & women'}</button>
              ))}
            </div>
            <div className="studio-looks">
              {starters.map(o => {
                const variant = o.id === 'f_starter_long' ? 'muslim' : o.id === 'f_starter_ankara' ? 'christian' : null;
                return (
                  <button type="button" key={o.id} aria-pressed={starterId === o.id}
                    data-testid={variant ? 'female-variant-' + variant : undefined}
                    onClick={() => setChoices(previous => ({ ...previous, [bodyTypeId]: o.id }))}>
                    <img draggable={false} src={'/models/looks/' + STARTER_MODELS[o.id] + '.webp'} alt="" />
                    <strong>{o.name}</strong>
                    {starterId === o.id && <i aria-hidden="true">&#10003;</i>}
                  </button>
                );
              })}
            </div>
            <p className="studio-detail" aria-live="polite">{look.description}</p>

          </>}
          <div hidden={tab !== 'Character' || !child}>
            <h3>Skin tone</h3>
            <div className="studio-tones">
              <button type="button" aria-label="Skin tone: Original" aria-pressed={skinTone === null} onClick={() => setSkinTone(null)}>Auto</button>
              {MELANIN_SWATCHES.map(sw => (
                <button type="button" key={sw.id} aria-label={'Skin tone: ' + sw.label} aria-pressed={skinTone === sw.hex}
                  style={{background: sw.hex}} onClick={() => setSkinTone(sw.hex)} />
              ))}
            </div>
          </div>
          {tab === 'Face' && (resolvedAssetId === 'red_rider' ? (
            <><h3>Face</h3><p className="studio-detail">The Red Rider’s helmet is part of the character.</p></>
          ) : <FacePhotoStep value={likeness} onChange={setLikeness} busy={setScanning} />)}
          {careerStep && <>
            <h3>Choose your career</h3>
            <p className="studio-detail" aria-live="polite">Suggested character · {look.name}</p>
            <div className="creator-grid-2">
              {(Object.values(CAREER_PILLARS)).map((cp) => (
                <button
                  key={cp.id}
                  type="button"
                  className={`creator-choice${pillar === cp.id ? ' selected' : ''}`}
                  aria-pressed={pillar === cp.id}
                  style={{ minHeight: 44 }}
                  onClick={() => selectCareer(cp.id)}
                >
                  <strong>{cp.badge} {cp.label}</strong>
                  <span className="creator-hint">{cp.defaultRoleTitle}</span>
                </button>
              ))}
            </div>
          </>}
          {tab === 'Profile' && <>
          <section style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <h3 className="creator-section">Ready to play</h3>
            {!restricted && !editing && <p className="studio-detail">You start with your character&apos;s original clothes. Buy individual pieces in Clothes Shop and wear them from Wardrobe.</p>}
            <label className="creator-label">
              Citizen name
              <input className="form-input" type="text" value={name} placeholder={starterName} maxLength={40} autoComplete="off" onChange={(e) => setName(e.target.value)} />
            </label>
          </section>
          </>}
        </div>
        {bodyError && <div role="alert" className="creator-status warn">{bodyError}</div>}
        <footer>
          <button type="button" disabled={scanning} onClick={()=>step?setTab(steps[step-1]):onCancel()}>Back</button>
          <button type="submit" aria-label={finalStep ? (editing ? 'Save character' : 'Continue to Enter World') : undefined} disabled={scanning || body.status !== 'ready' || !starterId}>{finalStep ? (editing ? 'Save' : 'Continue') : 'Next'} <span aria-hidden="true">&#8594;</span></button>
        </footer>
      </form>
    </main>
  );
};
