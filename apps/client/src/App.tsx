import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { CharacterProfile } from '@naija-life/shared';
import { localPlayerMotion } from './engine/playerMotion';
import { usePlayerSnapshot } from './engine/usePlayerSnapshot';

import { inputManager } from './engine/input/InputManager';
import { useVehicleOccupancy, vehicleOccupancy } from './gameplay/vehicleOccupancy';
import { ThirdPersonCamera } from './engine/camera/ThirdPersonCamera';
import { LocalPlayer } from './character/LocalPlayer';
import { CHARACTER_ASSETS, getSupportedActions, resolveCharacterAsset } from './character/config/characterAssets';
import { useGLTF } from '@react-three/drei';
import { StreetLifeScene } from './world/streetlife/StreetLifeScene';
import { ReferenceCamera } from './world/streetlife/ReferenceCamera';
import { spawnPoint } from './world/streetlife/layout';

const STREET_SPAWN = spawnPoint();

import { WelcomeScreen } from './screens/WelcomeScreen';
import { CharacterCreationScreen } from './screens/CharacterCreationScreen';
import { WorldEntryScreen } from './screens/WorldEntryScreen';

import { InGameHUD } from './ui/InGameHUD';
import { PhoneShell } from './ui/phone/PhoneShell';
import { PlayerCardModal } from './ui/PlayerCardModal';
import { AdminModal } from './ui/AdminModal';
import { ChatBox } from './ui/ChatBox';
import { HelpPanel } from './ui/HelpPanel';
import { SettingsModal } from './ui/SettingsModal';
import { PerfStats } from './ui/PerfStats';
import { MobileControls } from './ui/MobileControls';
import { LoadingOverlay } from './ui/LoadingOverlay';
import { PauseMenu } from './ui/PauseMenu';
import { JobMarkers, RouteMarkers } from './world/streetlife/RouteMarkers';
import { CheckoutPanel, ShelfPanel } from './ui/ShopPanels';
import { RestaurantOrderPanel, RestaurantTablePanel } from './ui/RestaurantPanels';
import { StoragePanel } from './ui/HomePanels';
import type { OpenPanel } from './gameplay/interactions';
import { InteractionPrompt } from './ui/GameplayHUD';
import { useEconomy } from './gameplay/demoEconomy';
import { testRoute } from './world/streetlife/testRoute';
import { DevNavToolbar, AppActiveScreen } from './ui/DevNavToolbar';
import { ReferencesModal } from './ui/ReferencesModal';
import { ErrorBoundary } from './ui/ErrorBoundary';
import { GraphicsSettings, DevMetrics, GRAPHICS_PRESETS, GraphicsQuality } from './types';

/**
 * In-scene monitor to capture live FPS and performance metrics
 */
const FrameStatsMonitorImpl: React.FC<{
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
const FrameStatsMonitor = React.memo(FrameStatsMonitorImpl);

export const App: React.FC = () => {
  // Navigation Screens ('world' keeps movement scene accessible; 'welcome', 'creator', 'world-entry' provide flows)
  // Normal launch flow: Welcome → Character → Enter World → Gameplay
  const [activeScreen, setActiveScreen] = useState<AppActiveScreen>('welcome');
  const [isPauseOpen, setIsPauseOpen] = useState(false);

  // Citizen Profile (Saved in state)
  const [profile, setProfile] = useState<CharacterProfile>({
    id: 'char_chidi_01',
    accountId: 'acc_demo_01',
    displayName: 'Chidi Okonkwo',
    appearance: {
      gender: 'male',
      skinTone: '#4d2f1f',
      clothingColorTop: '#cbb592', // Beige overshirt
      clothingColorBottom: '#26292f', // Charcoal
      headwear: 'Fade Haircut & Trimmed Beard',
      height: 1.8,
    },

    isNpc: false,
    roleTitle: 'Wuse 2 Resident',
  });

  // Fictional Prototype Economy (₦25,000 starting wallet per specification)
  // Wallet, delivery job, shop and inventory live in the local demo economy store.
  const econ = useEconomy();
  // Shop shelf / counter panel (blocks movement while open)
  const [shopPanel, setShopPanel] = useState<OpenPanel | null>(null);
  const isShopOpen = shopPanel !== null;

  // In-Game Modals and Overlays
  const [isPhoneOpen, setIsPhoneOpen] = useState(false);
  const [phoneInitialApp, setPhoneInitialApp] = useState<string | null>(null);
  const [isChatOpen, setIsChatOpen] = useState(false);
  const [isPlayerCardOpen, setIsPlayerCardOpen] = useState(false);
  const [isAdminOpen, setIsAdminOpen] = useState(false);
  const [isHelpOpen, setIsHelpOpen] = useState(false);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [isStatsOpen] = useState(true); // perf overlay shows whenever dev tools are on
  const [isReferencesOpen, setIsReferencesOpen] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [resetCounter, setResetCounter] = useState(0);
  const [devMode, setDevMode] = useState(false);
  // Dev hook for automated preset/performance checks.
  useEffect(() => {
    if (!import.meta.env.DEV) return;
    (window as unknown as { __setGraphics: (q: GraphicsQuality) => void }).__setGraphics = (q) => setSettings(GRAPHICS_PRESETS[q]);
  }, []);
  // 'reference' shows the street from the reference photo's viewpoint (separate from gameplay camera)
  const [cameraMode, setCameraMode] = useState<'follow' | 'reference'>('follow');
  // Shadow frustum, vehicle LOD and route checks follow the player's live position.
  const shadowFocusRef = useRef(localPlayerMotion.position);
  useEffect(() => {
    if (!import.meta.env.DEV) return; // reference camera is a developer tool
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) return;
      if (e.key.toLowerCase() === 'v') setCameraMode((m) => (m === 'follow' ? 'reference' : 'follow'));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // Graphics Settings
  const [settings, setSettings] = useState<GraphicsSettings>({
    quality: 'medium',
    shadows: true,
    dpr: Math.min(window.devicePixelRatio, 1.5),
    antialias: true,
    shadowMapSize: 1024,
  });

  // Player position for the HUD, minimap and panels: a throttled snapshot (≤10 Hz, only when
  // it changes). The camera, lighting and LOD read localPlayerMotion every frame instead.
  const playerTransform = usePlayerSnapshot(localPlayerMotion, 10);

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

  // Toggle Dev Mode with backtick / tilde key (Disabled in production)
  useEffect(() => {
    if (!import.meta.env.DEV) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === '`' || e.key === '~') {
        const activeEl = document.activeElement;
        const tag = activeEl?.tagName?.toLowerCase();
        if (
          tag === 'input' ||
          tag === 'textarea' ||
          (activeEl as HTMLElement)?.isContentEditable ||
          e.isComposing
        ) {
          return;
        }
        setDevMode((prev) => !prev);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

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

  // When any menu or modal is open, clear inputs to prevent movement drift
  const isMenuOpen =
    activeScreen !== 'world' ||
    isPauseOpen ||
    isShopOpen ||
    isPhoneOpen ||
    isPlayerCardOpen ||
    isAdminOpen ||
    isSettingsOpen ||
    isHelpOpen ||
    isReferencesOpen;

  useEffect(() => {
    if (isMenuOpen) {
      inputManager.clearAllInputs();
    }
  }, [isMenuOpen]);

  // Metrics only update while the dev stats panel is visible (otherwise this re-rendered the
  // whole app four times a second for nothing).
  const statsVisibleRef = useRef(false);
  statsVisibleRef.current = import.meta.env.DEV && devMode && isStatsOpen;
  const handleMetricsUpdate = useCallback((fps: number, frameTimeMs: number) => {
    if (!statsVisibleRef.current) return;
    const m = localPlayerMotion;
    setMetrics((prev) => ({
      ...prev,
      fps,
      frameTimeMs,
      playerPos: { x: m.position.x, y: m.position.y, z: m.position.z },
      playerSpeed: Math.hypot(m.velocity.x, m.velocity.z),
      isGrounded: m.isGrounded,
    }));
  }, []);

  // Vehicle occupancy (entry/exit only; no driving): exterior camera around the car.
  const occupiedVehicle = useVehicleOccupancy();
  const vehicleView = useMemo(
    () => (occupiedVehicle ? { target: occupiedVehicle.cameraTarget, distance: occupiedVehicle.cameraDistance, heading: occupiedVehicle.heading } : null),
    [occupiedVehicle]
  );

  const handleResetPosition = useCallback(() => {
    vehicleOccupancy.reset();
    setResetCounter((c) => c + 1);
    inputManager.resetRequested = true;
  }, []);

  // Leave World cleanly disconnects to Welcome Screen (Main Menu)
  const handleLeaveWorld = useCallback(() => {
    setIsPauseOpen(false);
    setShopPanel(null);
    setIsPhoneOpen(false);
    setIsChatOpen(false);
    setIsPlayerCardOpen(false);
    setIsAdminOpen(false);
    setIsSettingsOpen(false);
    setIsHelpOpen(false);
    testRoute.stop();
    vehicleOccupancy.reset();
    inputManager.clearAllInputs();
    setActiveScreen('welcome');
  }, []);

  // Retry after an asset failure: drop the cached failure, load again, remount the avatar.
  const [assetAttempt, setAssetAttempt] = useState(0);
  const handleRetryAssets = useCallback(() => {
    const url = CHARACTER_ASSETS.citizen_male.glbUrl;
    if (url) {
      useGLTF.clear(url);
      useGLTF.preload(url);
    }
    setAssetAttempt((a) => a + 1);
  }, []);

  const handleEnterWorld = useCallback(() => {
    // Every entry starts at the spawn, on foot, with a clean input state.
    vehicleOccupancy.reset();
    inputManager.clearAllInputs();
    setResetCounter((c) => c + 1);
    inputManager.resetRequested = true;
    setActiveScreen('world');
  }, []);

  // Esc / P: close the topmost panel, otherwise toggle the pause menu.
  useEffect(() => {
    if (activeScreen !== 'world') return;
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) return;
      const key = e.key.toLowerCase();
      if (key !== 'escape' && key !== 'p') return;
      if (isSettingsOpen || isHelpOpen || isPlayerCardOpen || isAdminOpen || isPhoneOpen || isShopOpen) {
        if (key === 'escape') {
          setShopPanel(null);
          setIsSettingsOpen(false);
          setIsHelpOpen(false);
          setIsPlayerCardOpen(false);
          setIsAdminOpen(false);
          setIsPhoneOpen(false);
        }
        return;
      }
      setIsPauseOpen((open) => !open);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [activeScreen, isSettingsOpen, isHelpOpen, isPlayerCardOpen, isAdminOpen, isPhoneOpen, isShopOpen]);

  const handleOpenPhoneWithApp = (appId: string) => {
    setPhoneInitialApp(appId);
    setIsPhoneOpen(true);
  };


  // Active character: gameplay, mobile controls and help all read its supported actions
  const playerGender = profile.appearance.gender || (profile.roleTitle?.toLowerCase().includes('female') ? 'female' : 'male');
  const playerAssetId = profile.appearance.assetId as 'citizen_female' | 'citizen_male' | undefined;
  const supportedActions = getSupportedActions(resolveCharacterAsset(playerAssetId, playerGender));

  return (
    <ErrorBoundary>
      <div style={{ position: 'relative', width: '100%', height: '100%' }}>
        {/* Loading Overlay */}
        <LoadingOverlay isLoading={isLoading} />

        {/* Persistent Dev Navigation Bar for UI Preview Mode (Disabled in production) */}
        {import.meta.env.DEV && devMode && (
          <DevNavToolbar
            currentScreen={activeScreen}
            onSelectScreen={setActiveScreen}
            onOpenPhoneApp={handleOpenPhoneWithApp}
            onOpenPlayerCard={() => setIsPlayerCardOpen(true)}
            onOpenAdmin={() => setIsAdminOpen(true)}
            onOpenReferences={() => setIsReferencesOpen(true)}
            onToggleReferenceCamera={() => setCameraMode((m) => (m === 'follow' ? 'reference' : 'follow'))}
            isReferenceCamera={cameraMode === 'reference'}
          />
        )}

        {/* 3D WebGL Canvas (Active when in 'world' or under menu overlays) */}
        <div className="webgl-container">
          <Canvas
            shadows={settings.shadows}
            // Never render more pixels than the screen has: on a 1x laptop, Medium (1.5) and
            // High (2.0) used to render 2.25–4x the pixels (measured 23.5 / 13.2 fps vs 41.5).
            dpr={Math.min(settings.dpr, window.devicePixelRatio || 1)}
            gl={{
              antialias: settings.antialias,
              powerPreference: 'high-performance',
            }}
            camera={{
              position: [0, 3.5, 6],
              fov: 50,
              near: 0.2,
              far: 2500, // distant hills of the street reference sit ~1.6 km away
            }}
            onCreated={(state) => {
              const { scene, gl } = state;
              if (import.meta.env.DEV) (window as unknown as { __r3fGame: unknown }).__r3fGame = state;
              // Ensure WebGL clears to sky blue, not black
              gl.setClearColor('#2a72c4', 1);
              scene.background = null; // let sky dome handle the background
            }}
          >
            {/* Wuse 2 Street Life: playable reconstruction of the street reference photo */}
            <StreetLifeScene
              shadows={settings.shadows}
              shadowMapSize={settings.shadowMapSize}
              quality={settings.quality}
              focusRef={shadowFocusRef}
              registerPhysics
            />

            {/* Local Player Character & Controller (halting input when menus are open) */}
            <LocalPlayer
              key={assetAttempt}
              motion={localPlayerMotion}
              resetSignal={resetCounter}
              isPaused={isMenuOpen}
              displayName={profile.displayName}
              gender={playerGender}
              shirtColor={profile.appearance.clothingColorTop}
              skinTone={profile.appearance.skinTone}
              assetId={playerAssetId}
              spawn={STREET_SPAWN}

            />

            {/* Third-person gameplay camera, or the fixed reference-photo camera (V key / dev toolbar) */}
            {cameraMode === 'reference' ? (
              <ReferenceCamera />
            ) : (
              <ThirdPersonCamera targetPosition={localPlayerMotion.position} resetSignal={resetCounter} vehicleView={vehicleView} />
            )}

            {/* Optional exploration test route: beacon + position checks */}
            <RouteMarkers playerRef={shadowFocusRef} />
            {/* Delivery job beacon (pickup / drop-off) */}
            <JobMarkers />

            {/* Performance Sampling Monitor */}
            <FrameStatsMonitor onMetricsUpdate={handleMetricsUpdate} />
          </Canvas>
        </div>

        {/* 1. Fullscreen Screen Flows */}
        {activeScreen === 'welcome' && (
          <WelcomeScreen
            onSignInSuccess={(username) => {
              setProfile((p) => ({ ...p, displayName: username }));
              setActiveScreen('world-entry');
            }}
            onGoToCharacterCreator={() => setActiveScreen('creator')}
          />
        )}

        {activeScreen === 'creator' && (
          <CharacterCreationScreen
            onConfirmCharacter={(newProfile) => {
              setProfile(newProfile);
              setActiveScreen('world-entry');
            }}
            onCancel={() => setActiveScreen('welcome')}
          />
        )}

        {activeScreen === 'world-entry' && (
          <WorldEntryScreen
            citizenName={profile.displayName}
            onEnterWorld={handleEnterWorld}
            onRetry={handleRetryAssets}
            retryCount={assetAttempt}
            onLeaveWorld={() => setActiveScreen('welcome')}
          />
        )}

        {/* 2. In-World Interactive Experience (when activeScreen === 'world') */}
        {activeScreen === 'world' && (
          <>
            {/* Mobile Touch Layer */}
            <MobileControls supportedActions={supportedActions} walkingEnabled={!occupiedVehicle} />

            {/* HUD Overlay */}
            <div className="ui-overlay">
              <InGameHUD
                citizenName={profile.displayName}
                walletBalance={econ.balance}
                playerTransform={playerTransform}
                onTogglePhone={() => {
                  setPhoneInitialApp(null);
                  setIsPhoneOpen((prev) => !prev);
                }}
                onToggleChat={() => setIsChatOpen((prev) => !prev)}
                onOpenPause={() => setIsPauseOpen(true)}
                onOpenJobs={() => {
                  setPhoneInitialApp('jobs');
                  setIsPhoneOpen(true);
                }}
                isPhoneOpen={isPhoneOpen}
                isChatOpen={isChatOpen}
              />

              <PauseMenu
                isOpen={isPauseOpen}
                onResume={() => setIsPauseOpen(false)}
                onOpenSettings={() => {
                  setIsPauseOpen(false);
                  setIsSettingsOpen(true);
                }}
                onOpenHelp={() => {
                  setIsPauseOpen(false);
                  setIsHelpOpen(true);
                }}
                onOpenCitizenCard={() => {
                  setIsPauseOpen(false);
                  setIsPlayerCardOpen(true);
                }}
                onResetSpawn={() => {
                  setIsPauseOpen(false);
                  handleResetPosition();
                }}
                onLeaveWorld={handleLeaveWorld}
                devTools={
                  import.meta.env.DEV
                    ? {
                        devMode,
                        onToggleDevMode: () => setDevMode((prev) => !prev),
                        onOpenModeration: () => {
                          setIsPauseOpen(false);
                          setIsAdminOpen(true);
                        },
                      }
                    : null
                }
              />

              {/* Contextual interactions (collect / deliver / shop) and feedback */}
              <InteractionPrompt
                playerX={playerTransform.position.x}
                playerZ={playerTransform.position.z}
                enabled={!isMenuOpen}
                onOpenPanel={setShopPanel}
              />
              {shopPanel?.kind === 'shelf' && <ShelfPanel shelfId={shopPanel.shelfId} onClose={() => setShopPanel(null)} />}
              {shopPanel?.kind === 'checkout' && (
                <CheckoutPanel playerX={playerTransform.position.x} playerZ={playerTransform.position.z} onClose={() => setShopPanel(null)} />
              )}
              {shopPanel?.kind === 'restaurant_order' && (
                <RestaurantOrderPanel playerX={playerTransform.position.x} playerZ={playerTransform.position.z} onClose={() => setShopPanel(null)} />
              )}
              {shopPanel?.kind === 'home_storage' && (
                <StoragePanel playerX={playerTransform.position.x} playerZ={playerTransform.position.z} onClose={() => setShopPanel(null)} />
              )}
              {shopPanel?.kind === 'restaurant_table' && (
                <RestaurantTablePanel playerX={playerTransform.position.x} playerZ={playerTransform.position.z} onClose={() => setShopPanel(null)} />
              )}

              {/* Nearby Spatial Chat */}
              <ChatBox
                isOpen={isChatOpen}
                onToggle={() => setIsChatOpen((prev) => !prev)}
              />

              {/* Collapsible Help / Controls Guide */}
              <HelpPanel
                supportedActions={supportedActions}
                isOpen={isHelpOpen}
                onClose={() => setIsHelpOpen(false)}
              />

              {/* Visual Settings Modal */}
              <SettingsModal
                isOpen={isSettingsOpen}
                onClose={() => setIsSettingsOpen(false)}
                settings={settings}
                onUpdateSettings={setSettings}
              />

              {/* Development Metrics Display — shown only in dev mode */}
              {import.meta.env.DEV && devMode && (
                <PerfStats
                  isOpen={isStatsOpen}
                  metrics={metrics}
                />
              )}
            </div>

            {/* In-Game Smartphone */}
            <PhoneShell
              isOpen={isPhoneOpen}
              onClose={() => setIsPhoneOpen(false)}
              profile={profile}
              initialApp={phoneInitialApp}
            />

            {/* Player Card Modal */}
            <PlayerCardModal
              isOpen={isPlayerCardOpen}
              onClose={() => setIsPlayerCardOpen(false)}
              targetPlayerName={profile.displayName}
              onSendTransferPrompt={(_recipient) => {
                setPhoneInitialApp('wallet');
                setIsPhoneOpen(true);
              }}
            />

            {/* Admin Moderation Console */}
            <AdminModal
              isOpen={isAdminOpen}
              onClose={() => setIsAdminOpen(false)}
            />
          </>
        )}

        {/* Realistic Visual References Modal */}
        <ReferencesModal
          isOpen={isReferencesOpen}
          onClose={() => setIsReferencesOpen(false)}
        />
      </div>
    </ErrorBoundary>
  );
};
