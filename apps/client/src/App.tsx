import React, { useState, useEffect, useCallback, useRef } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { PlayerTransform } from '@naija-life/shared';

import { inputManager } from './engine/input/InputManager';
import { ThirdPersonCamera } from './engine/camera/ThirdPersonCamera';
import { LocalPlayer } from './character/LocalPlayer';
import { DevelopmentTestScene } from './world/DevelopmentTestScene';

import { Header } from './ui/Header';
import { HelpPanel } from './ui/HelpPanel';
import { SettingsModal } from './ui/SettingsModal';
import { PerfStats } from './ui/PerfStats';
import { MobileControls } from './ui/MobileControls';
import { LoadingOverlay } from './ui/LoadingOverlay';
import { ErrorBoundary } from './ui/ErrorBoundary';
import { GraphicsSettings, DevMetrics } from './types';

/**
 * In-scene monitor to capture live FPS and performance metrics
 */
const FrameStatsMonitor: React.FC<{
  onMetricsUpdate: (fps: number, frameTimeMs: number) => void;
}> = ({ onMetricsUpdate }) => {
  const frameCountRef = useRef(0);
  const lastTimeRef = useRef(performance.now());
  const lastUpdateRef = useRef(performance.now());

  useFrame(() => {
    frameCountRef.current++;
    const now = performance.now();
    const deltaMs = now - lastTimeRef.current;
    lastTimeRef.current = now;

    if (now - lastUpdateRef.current >= 250) {
      const elapsedSec = (now - lastUpdateRef.current) / 1000;
      const currentFps = Math.round(frameCountRef.current / elapsedSec);
      frameCountRef.current = 0;
      lastUpdateRef.current = now;
      onMetricsUpdate(currentFps, deltaMs);
    }
  });

  return null;
};

export const App: React.FC = () => {
  // UI State
  const [isHelpOpen, setIsHelpOpen] = useState(false);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [isStatsOpen, setIsStatsOpen] = useState(true);
  const [isLoading, setIsLoading] = useState(true);
  const [resetCounter, setResetCounter] = useState(0);

  // Graphics Settings
  const [settings, setSettings] = useState<GraphicsSettings>({
    quality: 'medium',
    shadows: true,
    dpr: Math.min(window.devicePixelRatio, 1.5),
    antialias: true,
    shadowMapSize: 1024,
  });

  // Player Transform for Camera and Stats
  const [playerTransform, setPlayerTransform] = useState<PlayerTransform>({
    position: { x: 0, y: 0, z: 0 },
    rotationY: 0,
    velocity: { x: 0, y: 0, z: 0 },
    isGrounded: true,
    animation: 'idle',
  });

  // Performance Metrics
  const [metrics, setMetrics] = useState<DevMetrics>({
    fps: 60,
    frameTimeMs: 16.6,
    drawCalls: 0,
    triangles: 0,
    playerPos: { x: 0, y: 0, z: 0 },
    playerSpeed: 0,
    isGrounded: true,
  });

  // Initialize Input Manager
  useEffect(() => {
    inputManager.init();
    const timer = setTimeout(() => {
      setIsLoading(false);
    }, 600);

    return () => {
      clearTimeout(timer);
      inputManager.destroy();
    };
  }, []);

  const handleMetricsUpdate = useCallback((fps: number, frameTimeMs: number) => {
    const vx = playerTransform.velocity.x;
    const vz = playerTransform.velocity.z;
    const speed = Math.sqrt(vx * vx + vz * vz);

    setMetrics((prev) => ({
      ...prev,
      fps,
      frameTimeMs,
      playerPos: playerTransform.position,
      playerSpeed: speed,
      isGrounded: playerTransform.isGrounded,
    }));
  }, [playerTransform]);

  const handlePlayerTransformChange = useCallback((transform: PlayerTransform) => {
    setPlayerTransform(transform);
  }, []);

  const handleResetPosition = useCallback(() => {
    setResetCounter((c) => c + 1);
    inputManager.resetRequested = true;
  }, []);

  const targetVector = new THREE.Vector3(
    playerTransform.position.x,
    playerTransform.position.y,
    playerTransform.position.z
  );

  return (
    <ErrorBoundary>
      <div style={{ position: 'relative', width: '100%', height: '100%' }}>
        {/* Loading Overlay */}
        <LoadingOverlay isLoading={isLoading} />

        {/* 3D WebGL Canvas */}
        <div className="webgl-container">
          <Canvas
            shadows={settings.shadows}
            dpr={settings.dpr}
            gl={{
              antialias: settings.antialias,
              powerPreference: 'high-performance',
            }}
            camera={{
              position: [0, 3.5, 6],
              fov: 50,
              near: 0.1,
              far: 200,
            }}
          >
            {/* Environment Lighting */}
            <ambientLight intensity={0.45} />
            <hemisphereLight
              color="#d2e6fc"
              groundColor="#4a5d4e"
              intensity={0.65}
            />

            {/* Sunlight: Warm Nigerian afternoon sun */}
            <directionalLight
              position={[16, 28, 18]}
              intensity={1.25}
              color="#fff6e8"
              castShadow={settings.shadows}
              shadow-mapSize-width={settings.shadowMapSize}
              shadow-mapSize-height={settings.shadowMapSize}
              shadow-camera-near={0.5}
              shadow-camera-far={70}
              shadow-camera-left={-25}
              shadow-camera-right={25}
              shadow-camera-top={25}
              shadow-camera-bottom={-25}
              shadow-bias={-0.0005}
            />

            {/* Development Test Scene */}
            <DevelopmentTestScene />

            {/* Local Player Character & Controller */}
            <LocalPlayer
              onTransformChange={handlePlayerTransformChange}
              resetSignal={resetCounter}
            />

            {/* Third Person Orbit Camera */}
            <ThirdPersonCamera targetPosition={targetVector} />

            {/* Performance Sampling Monitor */}
            <FrameStatsMonitor onMetricsUpdate={handleMetricsUpdate} />
          </Canvas>
        </div>

        {/* Mobile Touch Layer */}
        <MobileControls />

        {/* HUD Overlay */}
        <div className="ui-overlay">
          <Header
            onToggleHelp={() => setIsHelpOpen((prev) => !prev)}
            onToggleSettings={() => setIsSettingsOpen((prev) => !prev)}
            onToggleStats={() => setIsStatsOpen((prev) => !prev)}
            onResetPosition={handleResetPosition}
            isHelpOpen={isHelpOpen}
            isSettingsOpen={isSettingsOpen}
            isStatsOpen={isStatsOpen}
          />

          <HelpPanel
            isOpen={isHelpOpen}
            onClose={() => setIsHelpOpen(false)}
          />

          <SettingsModal
            isOpen={isSettingsOpen}
            onClose={() => setIsSettingsOpen(false)}
            settings={settings}
            onUpdateSettings={setSettings}
          />

          <PerfStats
            isOpen={isStatsOpen}
            metrics={metrics}
          />
        </div>
      </div>
    </ErrorBoundary>
  );
};
