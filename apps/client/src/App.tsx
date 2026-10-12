import React, { useState, useEffect, useCallback, useRef } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { PlayerTransform, CharacterProfile, WalletTransaction } from '@naija-life/shared';

import { inputManager } from './engine/input/InputManager';
import { ThirdPersonCamera } from './engine/camera/ThirdPersonCamera';
import { LocalPlayer } from './character/LocalPlayer';
import { WuseStreetScene } from './world/WuseStreetScene';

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
import { DevNavToolbar, AppActiveScreen } from './ui/DevNavToolbar';
import { ReferencesModal } from './ui/ReferencesModal';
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
  // Navigation Screens ('world' keeps movement scene accessible; 'welcome', 'creator', 'world-entry' provide flows)
  const [activeScreen, setActiveScreen] = useState<AppActiveScreen>('world');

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
  const [walletBalance, setWalletBalance] = useState<number>(25000);
  const [transactions, setTransactions] = useState<WalletTransaction[]>([
    {
      id: 'tx_init_01',
      senderId: 'fct_grant',
      senderName: 'Abuja Starter Grant',
      recipientId: 'self',
      recipientName: 'You',
      amount: 25000,
      timestamp: Date.now() - 3600000,
      description: 'Initial Starter Allowance',
      status: 'completed',
    },
  ]);

  // In-Game Modals and Overlays
  const [isPhoneOpen, setIsPhoneOpen] = useState(false);
  const [phoneInitialApp, setPhoneInitialApp] = useState<string | null>(null);
  const [isChatOpen, setIsChatOpen] = useState(false);
  const [isPlayerCardOpen, setIsPlayerCardOpen] = useState(false);
  const [isAdminOpen, setIsAdminOpen] = useState(false);
  const [isHelpOpen, setIsHelpOpen] = useState(false);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [isStatsOpen, setIsStatsOpen] = useState(true);
  const [isReferencesOpen, setIsReferencesOpen] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [resetCounter, setResetCounter] = useState(0);
  const [devMode, setDevMode] = useState(false);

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

  // P2P Money Transfer Handler
  const handleSendMoney = useCallback((recipient: string, amount: number): boolean => {
    if (amount > walletBalance) return false;

    setWalletBalance((prev) => prev - amount);
    const newTx: WalletTransaction = {
      id: 'tx_' + Date.now().toString().slice(-6),
      senderId: profile.id,
      senderName: profile.displayName,
      recipientId: 'rec_' + recipient,
      recipientName: recipient,
      amount,
      timestamp: Date.now(),
      description: 'P2P Transfer to ' + recipient,
      status: 'completed',
    };
    setTransactions((prev) => [newTx, ...prev]);
    return true;
  }, [walletBalance, profile]);

  // Job Completion Payout Handler
  const handleJobCompleted = useCallback((payout: number, title: string) => {
    setWalletBalance((prev) => prev + payout);
    const newTx: WalletTransaction = {
      id: 'tx_' + Date.now().toString().slice(-6),
      senderId: 'employer',
      senderName: 'Abuja Employer',
      recipientId: profile.id,
      recipientName: profile.displayName,
      amount: payout,
      timestamp: Date.now(),
      description: `Wages for: ${title}`,
      status: 'completed',
    };
    setTransactions((prev) => [newTx, ...prev]);
  }, [profile]);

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

  // Leave World cleanly disconnects to Welcome Screen (Main Menu)
  const handleLeaveWorld = useCallback(() => {
    setIsPhoneOpen(false);
    setIsPlayerCardOpen(false);
    setIsAdminOpen(false);
    setActiveScreen('welcome');
  }, []);

  const handleOpenPhoneWithApp = (appId: string) => {
    setPhoneInitialApp(appId);
    setIsPhoneOpen(true);
  };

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

        {/* Persistent Dev Navigation Bar for UI Preview Mode (Disabled in production) */}
        {import.meta.env.DEV && devMode && (
          <DevNavToolbar
            currentScreen={activeScreen}
            onSelectScreen={setActiveScreen}
            onOpenPhoneApp={handleOpenPhoneWithApp}
            onOpenPlayerCard={() => setIsPlayerCardOpen(true)}
            onOpenAdmin={() => setIsAdminOpen(true)}
            onOpenReferences={() => setIsReferencesOpen(true)}
          />
        )}

        {/* 3D WebGL Canvas (Active when in 'world' or under menu overlays) */}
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
            onCreated={({ scene, gl }) => {
              // Ensure WebGL clears to sky blue, not black
              gl.setClearColor('#2a72c4', 1);
              scene.background = null; // let sky dome handle the background
            }}
          >
            {/* Modular Wuse 2 Walkable District Streetscape */}
            <WuseStreetScene
              shadows={settings.shadows}
              shadowMapSize={settings.shadowMapSize}
            />

            {/* Local Player Character & Controller (halting input when menus are open) */}
            <LocalPlayer
              onTransformChange={handlePlayerTransformChange}
              resetSignal={resetCounter}
              isPaused={isMenuOpen}
              displayName={profile.displayName}
              gender={profile.appearance.gender || (profile.roleTitle?.toLowerCase().includes('female') ? 'female' : 'male')}
              shirtColor={profile.appearance.clothingColorTop}
              skinTone={profile.appearance.skinTone}
              assetId={profile.appearance.assetId as any}

            />

            {/* Third Person Orbit Camera */}
            <ThirdPersonCamera targetPosition={targetVector} resetSignal={resetCounter} />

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
            onEnterWorld={() => setActiveScreen('world')}
            onLeaveWorld={() => setActiveScreen('welcome')}
          />
        )}

        {/* 2. In-World Interactive Experience (when activeScreen === 'world') */}
        {activeScreen === 'world' && (
          <>
            {/* Mobile Touch Layer */}
            <MobileControls />

            {/* HUD Overlay */}
            <div className="ui-overlay">
              <InGameHUD
                citizenName={profile.displayName}
                walletBalance={walletBalance}
                playerTransform={playerTransform}
                devMode={devMode}
                onTogglePhone={() => {
                  setPhoneInitialApp(null);
                  setIsPhoneOpen((prev) => !prev);
                }}
                onToggleChat={() => setIsChatOpen((prev) => !prev)}
                onTogglePlayerCard={() => setIsPlayerCardOpen((prev) => !prev)}
                onToggleAdmin={() => setIsAdminOpen((prev) => !prev)}
                onToggleStats={() => setIsStatsOpen((prev) => !prev)}
                onToggleSettings={() => setIsSettingsOpen((prev) => !prev)}
                onToggleHelp={() => setIsHelpOpen((prev) => !prev)}
                onResetPosition={handleResetPosition}
                onLeaveWorld={handleLeaveWorld}
                onToggleDevMode={() => setDevMode((prev) => !prev)}
                isPhoneOpen={isPhoneOpen}
                isChatOpen={isChatOpen}
                isStatsOpen={isStatsOpen}
              />

              {/* Nearby Spatial Chat */}
              <ChatBox
                isOpen={isChatOpen}
                onToggle={() => setIsChatOpen((prev) => !prev)}
              />

              {/* Collapsible Help / Controls Guide */}
              <HelpPanel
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
              walletBalance={walletBalance}
              onSendMoney={handleSendMoney}
              transactions={transactions}
              onJobCompleted={handleJobCompleted}
              initialApp={phoneInitialApp}
            />

            {/* Player Card Modal */}
            <PlayerCardModal
              isOpen={isPlayerCardOpen}
              onClose={() => setIsPlayerCardOpen(false)}
              targetPlayerName="Mama_Chidi_Vendor"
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
