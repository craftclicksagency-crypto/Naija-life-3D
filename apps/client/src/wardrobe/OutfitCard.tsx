import React from 'react';
import type { OutfitDefinition } from '@naija-life/shared';
import { canPreview3D, previewUnavailableReason } from './catalogue';

interface OutfitCardProps {
  outfit: OutfitDefinition;
  selected?: boolean;
  /** Small status line under the name (e.g. "Owned", "₦9,500"). */
  tag?: React.ReactNode;
  onSelect?: () => void;
  children?: React.ReactNode;
}

/** Outfit tile: flat swatch (3D preview only when the garment asset exists) plus asset status. */
export const OutfitCard: React.FC<OutfitCardProps> = ({ outfit, selected, tag, onSelect, children }) => {
  const preview = canPreview3D(outfit);
  const Tag = onSelect ? 'button' : 'div';
  return (
    <Tag
      type={onSelect ? 'button' : undefined}
      className={`outfit-card${selected ? ' selected' : ''}`}
      onClick={onSelect}
      aria-pressed={onSelect ? !!selected : undefined}
    >
      <div className="outfit-swatch" aria-hidden>
        {outfit.swatch.map((c, i) => (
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
        <div className={`outfit-asset ${preview ? 'ok' : 'missing'}`}>{preview ? '3D preview available' : previewUnavailableReason(outfit)}</div>
        {children}
      </div>
    </Tag>
  );
};
