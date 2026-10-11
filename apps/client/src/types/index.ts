export type GraphicsQuality = 'low' | 'medium' | 'high';

export interface GraphicsSettings {
  quality: GraphicsQuality;
  shadows: boolean;
  dpr: number;
  antialias: boolean;
  shadowMapSize: number;
}

export interface DevMetrics {
  fps: number;
  frameTimeMs: number;
  drawCalls: number;
  triangles: number;
  playerPos: { x: number; y: number; z: number };
  playerSpeed: number;
  isGrounded: boolean;
}
