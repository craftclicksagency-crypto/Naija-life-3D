import React from 'react';
import { DevMetrics } from '../types';

interface PerfStatsProps {
  isOpen: boolean;
  metrics: DevMetrics;
}

export const PerfStats: React.FC<PerfStatsProps> = ({ isOpen, metrics }) => {
  if (!isOpen) return null;

  return (
    <div
      className="glass-panel ui-interactive"
      style={{
        position: 'absolute',
        bottom: '80px',
        left: '16px',
        width: '210px',
        padding: '10px 12px',
        fontSize: '0.72rem',
        fontFamily: 'monospace',
        zIndex: 40,
        pointerEvents: 'auto',
      }}
    >
      <div style={{ fontWeight: 700, color: 'var(--color-naija-green-bright)', marginBottom: '4px' }}>
        DEV METRICS
      </div>
      <div style={{ display: 'flex', justifyContent: 'space-between' }}>
        <span>FPS:</span>
        <span style={{ color: metrics.fps >= 55 ? '#00d67d' : metrics.fps >= 30 ? '#f5a623' : '#ff4d4f' }}>
          {metrics.fps}
        </span>
      </div>
      <div style={{ display: 'flex', justifyContent: 'space-between' }}>
        <span>Frame:</span>
        <span>{metrics.frameTimeMs.toFixed(1)} ms</span>
      </div>
      <div style={{ display: 'flex', justifyContent: 'space-between' }}>
        <span>Position:</span>
        <span>
          {metrics.playerPos.x.toFixed(1)}, {metrics.playerPos.y.toFixed(1)}, {metrics.playerPos.z.toFixed(1)}
        </span>
      </div>
      <div style={{ display: 'flex', justifyContent: 'space-between' }}>
        <span>Speed:</span>
        <span>{metrics.playerSpeed.toFixed(1)} m/s</span>
      </div>
      <div style={{ display: 'flex', justifyContent: 'space-between' }}>
        <span>Grounded:</span>
        <span style={{ color: metrics.isGrounded ? '#00d67d' : '#f5a623' }}>
          {metrics.isGrounded ? 'YES' : 'AIR'}
        </span>
      </div>
    </div>
  );
};
