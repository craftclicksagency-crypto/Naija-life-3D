import React from 'react';

interface MinimapProps {
  playerX: number;
  playerZ: number;
  rotationY: number;
}

export const Minimap: React.FC<MinimapProps> = ({ playerX, playerZ, rotationY }) => {
  // World bounds are [-32, 32]. Map size 88px.
  // Transform player coords to minimap coordinates
  const mapRadius = 40;
  const scale = mapRadius / 32;

  const posX = Math.max(-mapRadius, Math.min(mapRadius, playerX * scale));
  const posZ = Math.max(-mapRadius, Math.min(mapRadius, playerZ * scale));

  return (
    <div
      style={{
        width: '88px',
        height: '88px',
        borderRadius: '50%',
        background: 'rgba(9, 13, 18, 0.85)',
        border: '2px solid rgba(0, 214, 125, 0.5)',
        backdropFilter: 'blur(8px)',
        position: 'relative',
        overflow: 'hidden',
        boxShadow: '0 4px 16px rgba(0, 0, 0, 0.6)',
      }}
    >
      {/* Radar sweep line */}
      <div
        style={{
          position: 'absolute',
          top: 0,
          left: '50%',
          width: '1px',
          height: '100%',
          background: 'rgba(0, 214, 125, 0.2)',
        }}
      />
      <div
        style={{
          position: 'absolute',
          top: '50%',
          left: 0,
          width: '100%',
          height: '1px',
          background: 'rgba(0, 214, 125, 0.2)',
        }}
      />

      {/* Road strip representation */}
      <div
        style={{
          position: 'absolute',
          top: '8px',
          left: '50%',
          transform: 'translateX(-50%)',
          width: '14px',
          height: '72px',
          background: 'rgba(255, 255, 255, 0.08)',
          borderLeft: '1px dashed rgba(255, 255, 255, 0.2)',
          borderRight: '1px dashed rgba(255, 255, 255, 0.2)',
        }}
      />

      {/* Kiosk blip */}
      <div
        style={{
          position: 'absolute',
          top: `${44 + 2 * scale}px`,
          left: `${44 + 5.5 * scale}px`,
          width: '6px',
          height: '6px',
          borderRadius: '50%',
          background: '#f5a623',
          boxShadow: '0 0 6px #f5a623',
        }}
        title="Mama Chidi Kiosk"
      />

      {/* Player Blip and Facing Needle */}
      <div
        style={{
          position: 'absolute',
          top: `${44 + posZ}px`,
          left: `${44 + posX}px`,
          transform: `translate(-50%, -50%) rotate(${-rotationY}rad)`,
          width: '12px',
          height: '12px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        {/* Facing arrowhead */}
        <div
          style={{
            width: 0,
            height: 0,
            borderLeft: '4px solid transparent',
            borderRight: '4px solid transparent',
            borderBottom: '9px solid #00d67d',
          }}
        />
      </div>

      {/* Compass 'N' */}
      <div
        style={{
          position: 'absolute',
          top: '2px',
          left: '50%',
          transform: 'translateX(-50%)',
          fontSize: '0.58rem',
          fontWeight: 800,
          color: '#00d67d',
        }}
      >
        N
      </div>
    </div>
  );
};
