import { STARTER_MODELS } from '../character/config/characterAssets';
import React from 'react';
import type { OutfitDefinition } from '@naija-life/shared';
import { canPreview3D, findOutfit, previewUnavailableReason } from './catalogue';

interface OutfitCardProps {
  outfit: OutfitDefinition;
  selected?: boolean;
  /** Small status line under the name (e.g. "Owned", "₦9,500"). */
  tag?: React.ReactNode;
  onSelect?: () => void;
  children?: React.ReactNode;
}

/** Outfit tile: use the rigged look thumbnail when available. */
export const OutfitCard: React.FC<OutfitCardProps> = ({ outfit, selected, tag, onSelect, children }) => {
  const starter = STARTER_MODELS[outfit.id];
  const thumbnail = findOutfit(outfit.id)?.thumbnail ?? (starter ? '/models/looks/' + starter + '.webp' : undefined);
  const preview = canPreview3D(outfit);
  const Tag = onSelect ? 'button' : 'div';
  return (
    <Tag
      type={onSelect ? 'button' : undefined}
      className={`outfit-card${selected ? ' selected' : ''}`}
      onClick={onSelect}
      aria-pressed={onSelect ? !!selected : undefined}
    >
      <div className="outfit-swatch" style={thumbnail ? {width:82, alignSelf:"center"} : undefined} aria-hidden>
        {thumbnail ? <img src={thumbnail} alt="" style={{width:"100%",aspectRatio:"1",objectFit:"contain",background:'#b9b6af',borderRadius:10}} /> : outfit.swatch.map((c, i) => (
          <span key={i} style={{ background: c }} />
        ))}
      </div>
      <div className="outfit-body">
        <div className="outfit-name">
          {outfit.name}
          {tag && <span className="outfit-tag">{tag}</span>}
        </div>
        <div className="outfit-desc">{outfit.description}</div>
        {outfit.optionalPieces?.length ? (
          <div className="outfit-desc">Optional: {outfit.optionalPieces.map((p) => p.name).join(', ')}</div>
        ) : null}
        <div className={`outfit-asset ${preview ? 'ok' : 'missing'}`}>{preview ? 'Ready to wear' : previewUnavailableReason(outfit)}</div>
        {children}
      </div>
    </Tag>
  );
};
