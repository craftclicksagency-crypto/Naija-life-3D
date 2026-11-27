export type GraphicsQuality = 'low' | 'medium' | 'high';

export interface GraphicsSettings {
  quality: GraphicsQuality;
  shadows: boolean;
  dpr: number;
  antialias: boolean;
  shadowMapSize: number;
}

/** Graphics presets (Settings modal). The street layout is identical at every level. */
export const GRAPHICS_PRESETS: Record<GraphicsQuality, GraphicsSettings> = {
  low: { quality: 'low', shadows: false, dpr: 1.0, antialias: false, shadowMapSize: 512 },
  medium: { quality: 'medium', shadows: true, dpr: 1.5, antialias: true, shadowMapSize: 1024 },
  high: { quality: 'high', shadows: true, dpr: 1.5, antialias: true, shadowMapSize: 2048 },
};

export interface DevMetrics {
  fps: number;
  frameTimeMs: number;
  drawCalls: number;
  triangles: number;
  playerPos: { x: number; y: number; z: number };
  playerSpeed: number;
  isGrounded: boolean;
}
