import { CharacterAppearanceContext } from '../character/CharacterAppearance';
import React, { useState } from 'react';
import { Canvas } from '@react-three/fiber';
import { OrbitControls, Shadow } from '@react-three/drei';
import {
  CAREER_PILLARS,
  DEFAULT_ORIGIN,
  ORIGINS,
  ORIGIN_ORDER,
  roleTitleForPillar,
  type BodyTypeId,
  type CareerPillar,
  type CharacterLikeness,
  type CharacterProfile,
  type OriginId,
} from '@naija-life/shared';
import { GltfCharacter } from '../character/GltfCharacter';
import { BODY_TYPES } from '../character/bodyTypes';
import { FacePhotoStep } from '../likeness/FacePhotoStep';
import { MELANIN_SWATCHES, outfitStyleFor, starterOutfits } from '../wardrobe/catalogue';
import { STARTER_MODELS, CHARACTER_ASSETS, isChild } from '../character/config/characterAssets';
import { randomCitizenName } from './citizenNames';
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
  // Owner decision 16 Dec 2026: women in the Underworld career start as the Young Hustler (woman_hustler).
  cartel: { male: 'm_starter_runner', female: 'f_starter_hustler' },
  security: { male: 'm_starter_police', female: 'f_starter_amara' },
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
  const [origin, setOrigin] = useState<OriginId>(DEFAULT_ORIGIN);
  const [likeness, setLikeness] = useState<CharacterLikeness>(editing?.appearance.likeness ?? { mode: 'preset', status: 'none' });
  // A saved character keeps its side of the child/adult line: an adult save switched to a child look would carry
  // adult progress (weapons, romance, marriage) into a child's game. A child account only ever sees child looks.
  const childSide = editing ? isChild(editing.appearance.assetId) : ageRestricted ? true : null;
  const starters = starterOutfits(bodyTypeId, true).filter(o => childSide === null || isChild(STARTER_MODELS[o.id]) === childSide);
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

  /**
   * Randomise the choices this step shows: career and body on the Career step; body, look and
   * (for children, the only models with a skin-tone choice) skin tone on the Character step.
   * Adult accounts get adult looks and age-restricted accounts get children, as when choosing by hand.
   */
  function randomise() {
    const pick = <T,>(items: readonly T[]) => items[Math.floor(Math.random() * items.length)];
    const nextBody = pick(Object.values(BODY_TYPES).filter(bt => bt.status === 'ready')).id;
    setBodyError(null);
    setBodyTypeId(nextBody);
    if (careerStep) {
      if (!editing) setPillar(pick(Object.values(CAREER_PILLARS)).id);
      setChoices({});
      return;
    }
    const looks = starterOutfits(nextBody, true).filter(o => isChild(STARTER_MODELS[o.id]) === (childSide ?? false));
    const nextLook = pick(looks).id;
    setChoices(previous => ({ ...previous, [nextBody]: nextLook }));
    if (isChild(STARTER_MODELS[nextLook])) setSkinTone(pick([null, ...MELANIN_SWATCHES.map(sw => sw.hex)]));
  }

  const handleFinish = (e: React.FormEvent) => {
    e.preventDefault();
    if (scanning) return;
    if (!finalStep) {
      setTab(steps[step + 1]);
      return;
    }
    // a new adult character starts with the chosen origin's money, clout and heat (before the role title, which reads clout)
    const chooseOrigin = !restricted && !editing;
    if (chooseOrigin) economy.startOrigin(origin);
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
      ...(chooseOrigin ? { originId: origin } : editing?.originId ? { originId: editing.originId } : {}),
      roleTitle: dynamicRole || roleTitleForPillar(pillar, economy.get().clout),
    });
  };


  const bodyStep = careerStep || tab === 'Character';
  const showTones = tab === 'Character' && child;

  return (
    <main className="citizen-studio">
      <div className="studio-stage">
        <div className={'studio-model' + (tab === 'Face' ? ' is-face' : '')} role="group" aria-label={`${look.name} character preview`}>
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
        <div className="studio-overlay">
          <div className="studio-top">
            <button type="button" className="studio-back" aria-label="Back" disabled={scanning} onClick={() => step ? setTab(steps[step - 1]) : onCancel()}>
              <span aria-hidden="true">&#x2039;</span>
            </button>
            <div>
              <div className="studio-mark"><i /> NAIJA LIFE</div>
              <h1 className="studio-title">{editing ? 'Edit citizen' : 'Character creation'}</h1>
            </div>
          </div>
          {bodyStep && (
            <section className="studio-body" aria-label="Choose a body">
              <h2 className="studio-label">Choose a body</h2>
              <div>
                {Object.values(BODY_TYPES).map(bt => (
                  <button key={bt.id} type="button" disabled={scanning || bt.status !== 'ready'} aria-pressed={bodyTypeId === bt.id}
                    aria-label={bt.id === 'male' ? 'Boys & men' : 'Girls & women'} title={bt.id === 'male' ? 'Boys & men' : 'Girls & women'}
                    onClick={() => {
                      if (bt.id === bodyTypeId) return;
                      setBodyError(null);
                      setBodyTypeId(bt.id);
                    }}><span aria-hidden="true">{bt.id === 'male' ? '\u2642\uFE0E' : '\u2640\uFE0E'}</span></button>
                ))}
              </div>
            </section>
          )}
          {bodyStep && (
            <button type="button" className="studio-random" disabled={scanning} onClick={randomise}>
              <span aria-hidden="true">&#x2684;</span> Randomise
            </button>
          )}
          <span className="studio-hint">Drag to rotate</span>
        </div>
      </div>
      <form className="studio-panel" onSubmit={handleFinish}>
        <nav aria-label="Citizen settings">
          {steps.map((item,index) => (
            <button type="button" key={item} disabled={scanning || index > step} aria-pressed={tab === item} onClick={() => setTab(item)}><b>{index + 1}</b>{' '}{item}</button>
          ))}
        </nav>
        <div className="studio-content" ref={content}>
          {tab === 'Character' && <>
            <h3 className="studio-label">Look</h3>
            <div className="studio-looks">
              {starters.map(o => {
                const variant = o.id === 'f_starter_long' ? 'muslim' : o.id === 'f_starter_ankara' ? 'christian' : null;
                return (
                  <button type="button" key={o.id} aria-pressed={starterId === o.id}
                    data-testid={variant ? 'female-variant-' + variant : undefined}
                    onClick={() => setChoices(previous => ({ ...previous, [bodyTypeId]: o.id }))}>
                    <img draggable={false} src={'/models/looks/' + STARTER_MODELS[o.id] + '.webp'} alt="" />
                    <strong>{o.name}</strong>
                  </button>
                );
              })}
            </div>
            <p className="studio-detail" aria-live="polite">{look.description}</p>
          </>}
          <div hidden={!showTones}>
            <h3 className="studio-label">Skin colour</h3>
            <div className="studio-tones">
              <button type="button" aria-label="Skin tone: Original" aria-pressed={skinTone === null} onClick={() => setSkinTone(null)}>Auto</button>
              {MELANIN_SWATCHES.map(sw => (
                <button type="button" key={sw.id} aria-label={'Skin tone: ' + sw.label} aria-pressed={skinTone === sw.hex}
                  style={{background: sw.hex}} onClick={() => setSkinTone(sw.hex)} />
              ))}
            </div>
          </div>
          {tab === 'Face' && (resolvedAssetId === 'red_rider' ? (
            <><h3 className="studio-label">Face</h3><p className="studio-detail">The Red Rider’s helmet is part of the character.</p></>
          ) : <><h3 className="studio-label">Face</h3><FacePhotoStep value={likeness} onChange={setLikeness} busy={setScanning} /></>)}
          {careerStep && <>
            <h3 className="studio-label">Career</h3>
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
            <h3 className="studio-label">Name</h3>
            <div className="studio-name">
              <input className="form-input" type="text" aria-label="Citizen name" value={name} placeholder={starterName} maxLength={40} autoComplete="off" onChange={(e) => setName(e.target.value)} />
              <button type="button" aria-label="Random name" onClick={() => setName(randomCitizenName(bodyTypeId, name))}><span aria-hidden="true">&#x2684;</span></button>
            </div>
            <p className="studio-note">Leave it empty to play as {starterName}.</p>
            {!restricted && !editing && <>
              <h3 className="studio-label">Origin</h3>
              <p className="studio-note">Where you are coming from. Everyone starts in a rented room in New Dawn.</p>
              <div className="studio-origins" role="radiogroup" aria-label="Origin">
                {ORIGIN_ORDER.map((id) => {
                  const o = ORIGINS[id];
                  return (
                    <button type="button" key={id} role="radio" aria-checked={origin === id} data-testid={'origin-' + id} onClick={() => setOrigin(id)}>
                      <span className="origin-head"><span aria-hidden="true">{o.badge}</span> <strong>{o.name}</strong><span className="origin-money">₦{o.balance.toLocaleString('en-NG')}</span></span>
                      <span className="origin-story">{o.story}</span>
                      <span className="origin-line plus">＋ {o.advantage}</span>
                      <span className="origin-line minus">－ {o.challenge}</span>
                    </button>
                  );
                })}
              </div>
            </>}
            {!restricted && !editing && <p className="studio-detail">You start with your character&apos;s original clothes. Buy individual pieces in Clothes Shop and wear them from Wardrobe.</p>}
          </>}
        </div>
        {bodyError && <div role="alert" className="creator-status warn">{bodyError}</div>}
        <footer>
          <button type="submit" aria-label={finalStep ? (editing ? 'Save character' : 'Continue to Enter World') : undefined} disabled={scanning || body.status !== 'ready' || !starterId}>{finalStep ? (editing ? 'Save' : 'Continue') : 'Next'} <span aria-hidden="true">&#8594;</span></button>
        </footer>
      </form>
    </main>
  );
};
