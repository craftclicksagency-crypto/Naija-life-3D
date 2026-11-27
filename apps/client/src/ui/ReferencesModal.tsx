import React, { useState } from 'react';
import { CHARACTER_ASSETS } from '../character/config/characterAssets';

interface ReferencesModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const ReferencesModal: React.FC<ReferencesModalProps> = ({ isOpen, onClose }) => {
  const [activeTab, setActiveTab] = useState<'references' | 'pipeline'>('references');

  if (!isOpen) return null;

  const references = [
    {
      id: 'female_char',
      title: 'Female Citizen Reference (Amina)',
      image: '/references/ref_character_female.jpg',
      aspect: 'Full-Body Archetype',
      description:
        'Olive draped hijab (#526233), cream blouse (#f7f2e8), charcoal wide-leg trousers (#2d3036), and white platform lifestyle trainers.',
      coverage: 'Full-body photo reference available.',
      implementation:
        'Modeled in CharacterView female archetype with linen-weave draped hijab, flowing cream blouse, ankle-flared wide trousers, and articulated joints.',
    },
    {
      id: 'male_char',
      title: 'Target Realistic Male Citizen (Full-Body)',
      image: '/references/ref_character_male.jpg',
      aspect: 'Realistic Male Multi-View Target',
      description:
        'Realistic male character wearing classic forest green T-shirt (#1e4620), medium-dark blue denim jeans, and white lifestyle trainers.',
      coverage: 'Full-body front/side/back target reference defined.',
      implementation:
        'Integrated Politician Agbada character GLB (/models/outfits/politician_agbada.glb, 1.71 MB) with Mixamo skeleton, full PBR materials/textures, upright standing idle, and embedded Walking/Running clips.',
    },
    {
      id: 'wuse2_street',
      title: 'Wuse 2 Abuja Street Reference',
      image: '/references/ref_wuse2_street.jpg',
      aspect: 'Environment & Atmosphere',
      description:
        'Iconic alternating black-and-white striped kerbs, contemporary commercial facades, planter boxes, solar lights, and mountain backdrop.',
      coverage: 'Streetscape environment reference available.',
      implementation:
        'Modeled in WuseStreetScene with alternating kerbstones, plaza storefronts, planters, solar lamps, and distant Abuja landscape.',
    },
    {
      id: 'sedan',
      title: 'Modern Sedan Vehicle Reference',
      image: '/references/ref_sedan.jpg',
      aspect: 'Vehicle Art Reference',
      description:
        'Grey metallic lacquer paint, chrome window trims, dual headlights, front grille, and multi-spoke alloy wheels.',
      coverage: 'Parked testing asset reference available.',
      implementation:
        'Modeled as an in-scene 3D parked sedan with metallic PBR shader and obstacle collision for scale testing.',
    },
  ];

  return (
    <div
      className="glass-panel ui-interactive"
      style={{
        position: 'absolute',
        top: '50%',
        left: '50%',
        transform: 'translate(-50%, -50%)',
        width: 'min(920px, calc(100vw - 32px))',
        maxHeight: '90vh',
        padding: '24px',
        zIndex: 90,
        display: 'flex',
        flexDirection: 'column',
      }}
    >
      {/* Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '14px' }}>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <span className="naija-badge">Authentic Art & Asset Pipeline</span>
            <span style={{ fontSize: '0.72rem', color: '#00d67d' }}>NAIJA Life Specification</span>
          </div>
          <h3 style={{ fontSize: '1.25rem', fontWeight: 800, color: '#fff', marginTop: '4px' }}>
            Visual References, Character Pipeline & Rigging Audit
          </h3>
        </div>
        <button
          onClick={onClose}
          style={{ background: 'none', border: 'none', color: '#8e9ea9', fontSize: '1.3rem', cursor: 'pointer' }}
        >
          ✕
        </button>
      </div>

      {/* Tabs */}
      <div style={{ display: 'flex', gap: '8px', marginBottom: '14px', borderBottom: '1px solid rgba(255,255,255,0.1)', paddingBottom: '8px' }}>
        <button
          onClick={() => setActiveTab('references')}
          style={{
            background: activeTab === 'references' ? '#00d67d' : 'rgba(255,255,255,0.08)',
            color: activeTab === 'references' ? '#0a0f16' : '#fff',
            border: 'none',
            borderRadius: '6px',
            padding: '6px 14px',
            fontSize: '12px',
            fontWeight: 700,
            cursor: 'pointer',
          }}
        >
          Visual References (4)
        </button>
        <button
          onClick={() => setActiveTab('pipeline')}
          style={{
            background: activeTab === 'pipeline' ? '#00d67d' : 'rgba(255,255,255,0.08)',
            color: activeTab === 'pipeline' ? '#0a0f16' : '#fff',
            border: 'none',
            borderRadius: '6px',
            padding: '6px 14px',
            fontSize: '12px',
            fontWeight: 700,
            cursor: 'pointer',
          }}
        >
          Character Asset Pipeline & Skeletons
        </button>
      </div>

      {/* Tab 1: Visual References */}
      {activeTab === 'references' && (
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
            gap: '14px',
            flex: 1,
            overflowY: 'auto',
            paddingRight: '4px',
          }}
        >
          {references.map((ref) => (
            <div
              key={ref.id}
              style={{
                background: 'rgba(0,0,0,0.4)',
                border: '1px solid var(--color-border)',
                borderRadius: '10px',
                overflow: 'hidden',
                display: 'flex',
                flexDirection: 'column',
              }}
            >
              <div style={{ height: '200px', overflow: 'hidden', background: '#0a0f16', position: 'relative' }}>
                <img
                  src={ref.image}
                  alt={ref.title}
                  style={{ width: '100%', height: '100%', objectFit: 'contain' }}
                />
                <span
                  style={{
                    position: 'absolute',
                    top: '8px',
                    left: '8px',
                    background: 'rgba(9,13,18,0.85)',
                    color: '#00d67d',
                    fontSize: '0.65rem',
                    fontWeight: 700,
                    padding: '2px 6px',
                    borderRadius: '4px',
                    border: '1px solid rgba(0,214,125,0.4)',
                  }}
                >
                  {ref.aspect}
                </span>
              </div>

              <div style={{ padding: '12px', flex: 1, display: 'flex', flexDirection: 'column', gap: '6px' }}>
                <h4 style={{ fontSize: '0.86rem', fontWeight: 700, color: '#fff' }}>{ref.title}</h4>
                <p style={{ fontSize: '0.72rem', color: 'var(--color-text-muted)', lineHeight: 1.3 }}>
                  {ref.description}
                </p>
                <div style={{ fontSize: '0.68rem', color: '#ffb84d', background: 'rgba(255, 184, 77, 0.1)', padding: '6px', borderRadius: '4px' }}>
                  {ref.coverage}
                </div>
                <div
                  style={{
                    fontSize: '0.68rem',
                    color: '#00d67d',
                    background: 'rgba(0,135,81,0.15)',
                    padding: '6px',
                    borderRadius: '6px',
                    marginTop: 'auto',
                  }}
                >
                  <b>3D Translation:</b> {ref.implementation}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Tab 2: Asset Pipeline, Licences, Skeletons & Morph Targets */}
      {activeTab === 'pipeline' && (
        <div style={{ flex: 1, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '14px', paddingRight: '4px' }}>
          {Object.values(CHARACTER_ASSETS).map((asset) => (
            <div
              key={asset.id}
              style={{
                background: 'rgba(15, 23, 42, 0.7)',
                border: '1px solid rgba(255, 255, 255, 0.1)',
                borderRadius: '10px',
                padding: '16px',
                display: 'flex',
                flexDirection: 'column',
                gap: '8px',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <h4 style={{ fontSize: '1rem', fontWeight: 700, color: '#00d67d' }}>{asset.displayName}</h4>
                <span
                  style={{
                    fontSize: '0.7rem',
                    padding: '2px 8px',
                    borderRadius: '4px',
                    background: 'rgba(255, 184, 77, 0.15)',
                    color: '#ffb84d',
                    border: '1px solid rgba(255, 184, 77, 0.4)',
                  }}
                >
                  Asset Status: {asset.metadata.status === 'ready' ? 'Ready (in use)' : 'Missing (not supplied)'}
                </span>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px', fontSize: '0.75rem', marginTop: '4px' }}>
                <div>
                  <span style={{ color: '#8e9ea9' }}>Target GLB Path:</span>{' '}
                  <code style={{ color: '#fff' }}>{asset.glbUrl ?? 'none'}</code>
                </div>
                <div>
                  <span style={{ color: '#8e9ea9' }}>Expected Skeleton:</span>{' '}
                  <span style={{ color: '#fff' }}>{asset.metadata.expectedSkeleton}</span>
                </div>
                <div>
                  <span style={{ color: '#8e9ea9' }}>License Specification:</span>{' '}
                  <span style={{ color: '#fff' }}>{asset.metadata.license}</span>
                </div>
                <div>
                  <span style={{ color: '#8e9ea9' }}>Animation Clips Supported:</span>{' '}
                  <span style={{ color: '#fff' }}>Idle, Walk, Run, Turn, Wave, Sit Down, Seated Idle, Stand Up</span>
                </div>
              </div>

              {asset.metadata.missingReferenceNotes && (
                <div style={{ fontSize: '0.72rem', color: '#ffb84d', background: 'rgba(255, 184, 77, 0.1)', padding: '8px', borderRadius: '6px' }}>
                  {asset.metadata.missingReferenceNotes}
                </div>
              )}

              <div style={{ background: 'rgba(0,0,0,0.3)', padding: '10px', borderRadius: '6px', fontSize: '0.72rem' }}>
                <div style={{ color: '#00d67d', fontWeight: 700, marginBottom: '4px' }}>Clothing & Deformation Audit:</div>
                <div style={{ color: '#c5d0d8', marginBottom: '2px' }}>• <b>Top:</b> {asset.clothingAudit.topType}</div>
                <div style={{ color: '#c5d0d8', marginBottom: '2px' }}>• <b>Bottom:</b> {asset.clothingAudit.bottomType}</div>
                <div style={{ color: '#c5d0d8', marginBottom: '2px' }}>• <b>Headwear:</b> {asset.clothingAudit.headwearType}</div>
                <div style={{ color: '#c5d0d8', marginBottom: '4px' }}>• <b>Footwear:</b> {asset.clothingAudit.footwearType}</div>
                <div style={{ color: '#8e9ea9', fontSize: '0.7rem' }}><b>Rigging Notes:</b> {asset.clothingAudit.deformationNotes}</div>
                <div style={{ color: '#8e9ea9', fontSize: '0.7rem', marginTop: '2px' }}><b>Clipping Risk:</b> {asset.clothingAudit.clippingRiskNotes}</div>
              </div>
            </div>
          ))}

          {/* Multiplayer & Server Validation Note */}
          <div style={{ background: 'rgba(0, 135, 81, 0.1)', border: '1px solid rgba(0, 214, 125, 0.3)', borderRadius: '8px', padding: '12px', fontSize: '0.75rem' }}>
            <div style={{ color: '#00d67d', fontWeight: 700, marginBottom: '4px' }}>Multiplayer Replication & Server Validation Architecture:</div>
            <p style={{ color: '#c5d0d8', margin: 0, lineHeight: 1.4 }}>
              • <b>Client-Authoritative Rendering:</b> Model rendering and animation blending are decoupled from input sampling.<br />
              • <b>Server Validated Actions:</b> Locomotion speed (anti-speedhack), seat occupancy lock (prevents double seating on bench_w1/w2), and transactional interactions require server verification.<br />
              • <b>Transient Broadcasts:</b> Emotes/waves and cosmetic gestures broadcast lightweight state IDs without blocking physics ticks.
            </p>
          </div>
        </div>
      )}
    </div>
  );
};
