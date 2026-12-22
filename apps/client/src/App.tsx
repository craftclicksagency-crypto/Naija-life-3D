import { CharacterAppearanceContext } from './character/CharacterAppearance';
import { useHudArea } from './world/hudArea';
import { EstateBus, BusPanel, busSavePoint } from './world/vehicles/EstateBus';
import { estateFocus } from './gameplay/propertyOwnership';
import { interiorSavePoint } from './world/wuse2/interiors/siteInterior';
import { BUS_KEY } from './gameplay/busService';
import { StreetCast } from './world/StreetNpcLayer';
import { FamilyHud } from './screens/FamilyHud';
import React, { Suspense, lazy, useState, useEffect, useLayoutEffect, useCallback, useMemo, useRef } from 'react';
import { DEFAULT_DISTRICT, districtById } from '@naija-life/shared';
import type { AccountDetails, GameAccount } from './accounts/accountClient';
import { activeLocation, useActiveLocation } from './world/activeLocation';
import { WORLD_LOADERS, Wuse2HudLazy, getLoadedWorld, isLoadableWorld } from './world/worldLoaders';
import { readCurrentSave, writeSave, applySaveEconomy, resetGameProgress, savedVehiclePoses, type SaveV1 } from './gameplay/saveGame';
import { storeAccountSave } from './gameplay/saveStorage';
import { ServicePanel } from './ui/ServicePanel';
import { TravelOverlay } from './ui/TravelUI';
import { LoadingOverlay } from './ui/LoadingOverlay';
import { TaxiPanel } from './ui/map/TaxiPanel';
import { DrivingHUD } from './ui/DrivingHUD';
import { DrivingControls } from './ui/DrivingControls';
import { journeyTravel, taxiService } from './gameplay/localTransport';
import { physicsWorld } from './engine/physics/collision';
import { compileOutlivesRemoval } from './engine/scene/warmScene';
import { linkTransit } from './world/link/LinkWatcher';
import { movedWithTheCity } from './world/link/movedCity';
import { MissionWatcher } from './world/link/MissionWatcher';
import { DisposeOnLeave } from './world/DisposeOnLeave';
import { cameraMode as viewMode } from './engine/camera/cameraMode';
import { Canvas, useFrame } from '@react-three/fiber';
import { CharacterProfile } from '@naija-life/shared';
import { localPlayerMotion } from './engine/playerMotion';
import { WithPlayer } from './engine/WithPlayer';
import { arrival } from './world/wuse2/tiles/tileStore';

import { inputManager } from './engine/input/InputManager';
import { useVehicleOccupancy, vehicleOccupancy } from './gameplay/vehicleOccupancy';
import { ThirdPersonCamera } from './engine/camera/ThirdPersonCamera';
import { LocalPlayer } from './character/LocalPlayer';
import { CHARACTER_ASSETS, isNewResident, isChild, CHILD_HEIGHTS, type CharacterAssetId, getSupportedActions, resolveCharacterAsset } from './character/config/characterAssets';
import { useFullscreenOverlay } from './ui/fullscreenOverlay';
import { PerformanceMonitor, useGLTF, useProgress } from '@react-three/drei';
import { streetLayout } from './world/streetlife/physics';
import { StreetLifeScene } from './world/streetlife/StreetLifeScene';
import { ReferenceCamera } from './world/streetlife/ReferenceCamera';
import { spawnPoint } from './world/streetlife/layout';
import { COMMUNITY_NAME, COMMUNITY_START, inPlot } from './world/community/communityPlan';
import { ROOM_REST, inSlumRoom, roomToWorld, roomYaw, slumRoomFloor } from './world/community/slumRoomPlan';
import { ROOM_REST_SPOTS, homeRest } from './gameplay/homeRest';
import { playerInCommunity } from './world/community/streetPoint';

const STREET_SPAWN = spawnPoint();
/** Spawn of a location: the registry's first spawn, or the Abuja Estate street spawn. */
/**
 * The HUD and pause-menu location line. Abuja Estate stands in Wuse II (owner, 19 Dec 2026), so it reads "Wuse II · Abuja Estate"; the district ids and registry names stay.
 */
const hudLocationLabel = (id: string) =>
  id === DEFAULT_DISTRICT ? 'Wuse II · Abuja Estate' : (districtById(id)?.displayName ?? 'Wuse II · Abuja Estate');
/** A new player's start, in the Wuse II world (owner, 19 Dec 2026: every new user starts in the community). */
const NEW_GAME = { location: 'wuse-2', point: COMMUNITY_START };
/**
 * A new game begins at home (Phase 02, journey step 02, 22 Dec 2026): in the rented room, waking on the mattress
 * (world/community/slumRoomPlan.ts). Reset spawn still uses the street point in front of No. 12.
 */
const WAKE_POINT = (() => { const w = roomToWorld(ROOM_REST.mattress.stand.x, ROOM_REST.mattress.stand.z); return { x: w.x, y: COMMUNITY_START.y, z: w.z, yaw: roomYaw(Math.PI) }; })();
const spawnOf = (id: string) => { const s = districtById(id)?.spawns[0]; return s ? { x: s.x, y: s.y, z: s.z } : STREET_SPAWN; };

import { WelcomeScreen } from './screens/WelcomeScreen';
import { CharacterCreationScreen } from './screens/CharacterCreationScreen';
import { WorldEntryScreen } from './screens/WorldEntryScreen';

import { InGameHUD } from './ui/InGameHUD';
import { PhoneShell } from './ui/phone/PhoneShell';
import { PlayerCardModal } from './ui/PlayerCardModal';
import { PlayerSheet, type PlayerSheetTab } from './ui/PlayerSheet';
import { AdminModal } from './ui/AdminModal';
import { ChatBox } from './ui/ChatBox';
import { HelpPanel } from './ui/HelpPanel';
import { SettingsModal } from './ui/SettingsModal';
import { PerfStats } from './ui/PerfStats';
import { MobileControls } from './ui/MobileControls';
import { PauseMenu } from './ui/PauseMenu';
import { JobMarkers, RouteMarkers } from './world/streetlife/RouteMarkers';
import { ThreatScene } from './world/ThreatScene';
import { CheckoutPanel, ShelfPanel } from './ui/ShopPanels';
import { RestaurantOrderPanel, RestaurantTablePanel } from './ui/RestaurantPanels';
import { BedroomPanel, StoragePanel } from './ui/HomePanels';
import type { OpenPanel } from './gameplay/interactions';
import { InteractionPrompt } from './ui/GameplayHUD';
import { HousingNotices } from './ui/HousingNotices';
import { ChapterCard, DialoguePanel } from './ui/DialoguePanel';
import { FirstRunHints, firstRunHintsSeen } from './ui/FirstRunHints';
import './engine/audio/uiSound'; // button taps everywhere (one page listener)
import { theme } from './engine/audio/theme';
import { economy, useEconomy } from './gameplay/demoEconomy';
import { testRoute } from './world/streetlife/testRoute';
import { DevNavToolbar, AppActiveScreen } from './ui/DevNavToolbar';
import { ReferencesModal } from './ui/ReferencesModal';
import { ErrorBoundary } from './ui/ErrorBoundary';
import { GraphicsSettings, DevMetrics, GRAPHICS_PRESETS, GraphicsQuality } from './types';
import { GraphicsEnhancer } from './engine/scene/GraphicsEnhancer';
import { LampPool } from './engine/scene/LampPool';
import { lowEnd } from './engine/deviceProfile';
import { installLowEndRendering } from './engine/scene/lowEndRendering';
import { tuned } from './engine/graphicsTuning';
import { vehicleCarry } from './gameplay/vehicleCarry';
import { TAXI_KEY } from './gameplay/taxiCar';
import { vehicleOwnership } from './gameplay/vehicleOwnership';
import { isStreetCarKey } from './world/vehicles/FleetVehicles';

const FullMap = lazy(() => import('./ui/map/FullMap').then(module => ({ default: module.FullMap })));
const LandmarkPanel = lazy(() => import('./ui/LandmarkPanel').then(module => ({ default: module.LandmarkPanel })));

// before the Canvas compiles a shader or loads a model
installLowEndRendering();

/** Device test build only (vite --mode android-perf): records frame times, freezes, loading, memory and touch delay. */
const PERF_BUILD = import.meta.env.MODE === 'android-perf';
const DeviceRecorder = PERF_BUILD ? lazy(() => import('./perf/DeviceRecorder').then(module => ({ default: module.DeviceRecorder }))) : null;

if (import.meta.env.DEV) {
  void import('./dev/canvasRecorder');
  void import('./dev/hudRecorder');
  void import('./dev/testHooks');
}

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

function OpeningReadiness({ estate, ready, onReady }: { estate: boolean; ready: boolean; onReady: () => void }) {
  const framesReady = useRef(0);
  useFrame(() => {
    if (!ready || (estate && !streetLayout) || useProgress.getState().active) {
      framesReady.current = 0;
      return;
    }
    // Leave the cover up through the first complete frame of the starting environment.
    if (++framesReady.current === 2) onReady();
  });
  return null;
}

interface AppProps {
  account: GameAccount;
  openingSave: SaveV1 | null;
  syncSave: (save: SaveV1) => void;
  onUpdateAccount: (details: AccountDetails) => Promise<void>;
  onSignOut?: () => Promise<void>;
}

export const App: React.FC<AppProps> = ({ account, openingSave: storedSave, syncSave, onUpdateAccount, onSignOut }) => {
  // Navigation Screens ('world' keeps movement scene accessible; 'welcome', 'creator', 'world-entry' provide flows)
  // Normal launch flow: Welcome → Character → Enter World → Gameplay
  const [activeScreen, setActiveScreen] = useState<AppActiveScreen>('welcome');
  const [opening, setOpening] = useState(true);
  const [wuseViewReady, setWuseViewReady] = useState(false);
  const [estateMounted, setEstateMounted] = useState(false);
  const handleEstateMounted = useCallback(() => setEstateMounted(true), []);
  const openingSpawnPrepared = useRef(false);
  // The theme plays on the menu screens and fades out as the player enters the world.
  useEffect(() => { if (activeScreen === 'world') theme.stop('title'); else theme.play('title'); }, [activeScreen]);
  const showWorld = opening || activeScreen === 'world-entry' || activeScreen === 'world';
  const [worldOpened, setWorldOpened] = useState(false);
  useEffect(() => {
    if (!showWorld || worldOpened) return;
    // Paint the arrival screen before initialising the renderer and city assets.
    let mountFrame = 0;
    const paintFrame = requestAnimationFrame(() => {
      mountFrame = requestAnimationFrame(() => setWorldOpened(true));
    });
    return () => { cancelAnimationFrame(paintFrame); cancelAnimationFrame(mountFrame); };
  }, [showWorld, worldOpened]);
  const [isPauseOpen, setIsPauseOpen] = useState(false);

  // Citizen Profile (Saved in state)
  const [profile, setProfile] = useState<CharacterProfile>({
    id: 'char_chidi_01',
    accountId: account.id,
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

  const initialProfile = useRef(profile);
  const childAccount = account.age !== null && account.age < 18;
  const childPlayer = childAccount || isChild(profile.appearance.assetId);

  // Fictional Prototype Economy (₦25,000 starting wallet per specification)
  // Wallet, delivery job, shop and inventory live in the local demo economy store.
  const econ = useEconomy();

  // ---- Location system (world registry): one location mounted at a time; Abuja Estate by default.
  const location = useActiveLocation();
  // FCT road-only ground (stage A1): the real district name in the top bar (world/hudArea.ts)
  const hudArea = useHudArea();
  const [travelTo, setTravelTo] = useState<string | null>(null);
  /** Bumped to load the same area afresh at another spot (going to a map pin in the area one is in). */
  const [worldVisit, setWorldVisit] = useState(0);
  /** Where to put the player once that fresh load is ready (not before: its ground is not there yet). */
  const pendingSpotRef = useRef<{ x: number; y: number; z: number; yaw?: number; snap?: boolean } | null>(null);
  /** Where the player is placed on the next reset: a saved position, else the location's spawn. */
  const [restorePoint, setRestorePoint] = useState<{ x: number; y: number; z: number; yaw?: number; snap?: boolean } | null>(null);
  // the last area change was by road (the estate's entrance): keep the view
  const [roadTravel, setRoadTravel] = useState(false);
  const roadTravelRef = useRef(false);
  const spawn = useMemo((): { x: number; y: number; z: number; yaw?: number } => restorePoint ?? spawnOf(location.id), [restorePoint, location.id]);
  const openingSave = useMemo(() => storedSave && movedWithTheCity(storedSave), [storedSave]);
  const [saved, setSaved] = useState<SaveV1 | null>(openingSave);
  const [editingCharacter, setEditingCharacter] = useState<CharacterProfile | null>(null);
  const [localSave] = useState(readCurrentSave);
  const [profileOnMenu, setProfileOnMenu] = useState(false);
  // Shop shelf / counter panel (blocks movement while open)
  const [shopPanel, setShopPanel] = useState<OpenPanel | null>(null);
  const isShopOpen = shopPanel !== null;

  // In-Game Modals and Overlays
  const [isPhoneOpen, setIsPhoneOpen] = useState(false);
  // Full-screen map (minimap tap, phone Locations); the 3D view is paused while it is open
  const [isMapOpen, setIsMapOpen] = useState(false);
  const [mapQuery, setMapQuery] = useState('');
  const openMap = useCallback((query = '') => { setIsPhoneOpen(false); setMapQuery(query); setIsMapOpen(true); }, []);
  const [phoneInitialApp, setPhoneInitialApp] = useState<string | null>(null);
  const [isChatOpen, setIsChatOpen] = useState(false);
  const [isPlayerCardOpen, setIsPlayerCardOpen] = useState(false);
  const [playerSheetTab, setPlayerSheetTab] = useState<PlayerSheetTab | null>(null);
  const [isAdminOpen, setIsAdminOpen] = useState(false);
  const [isHelpOpen, setIsHelpOpen] = useState(false);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [isStatsOpen] = useState(true); // perf overlay shows whenever dev tools are on
  const [isReferencesOpen, setIsReferencesOpen] = useState(false);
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
      if (e.key.toLowerCase() === 'v' && !vehicleOccupancy.get().occupied && activeLocation.get().id === DEFAULT_DISTRICT) {
        setCameraMode((m) => (m === 'follow' ? 'reference' : 'follow'));
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const [touchDevice] = useState(() => window.matchMedia('(pointer: coarse)').matches);
  const [adaptiveDpr, setAdaptiveDpr] = useState(1);
  // The full-screen wardrobe covers the world: stop drawing the world while it is open.
  const wardrobeOpen = useFullscreenOverlay();
  const [settings, setSettings] = useState<GraphicsSettings>(() => {
    let quality: GraphicsQuality = lowEnd ? 'low' : touchDevice ? 'medium' : 'high';
    try {
      const preferred = localStorage.getItem('naija-life-3d.graphics-choice.' + account.id);
      if (preferred === 'low' || preferred === 'medium' || preferred === 'high') quality = preferred;
    } catch { /* Use the device default. */ }
    return GRAPHICS_PRESETS[quality];
  });
  // Keep the lighting and textures of Medium while limiting distant detail and extra render passes on phones.
  const mobileMedium = touchDevice && settings.quality === 'medium';
  const sceneQuality = mobileMedium ? 'low' : settings.quality;
  const adaptiveResolution = touchDevice || settings.quality === 'low';
  const maxDpr = Math.min(window.devicePixelRatio || 1, mobileMedium || lowEnd ? 1.25 : 1.5);
  const minDpr = lowEnd ? tuned('minDpr', 1) : touchDevice && settings.quality !== 'high' ? 0.75 : 1;
  const dpr = adaptiveResolution ? Math.min(maxDpr, Math.max(minDpr, adaptiveDpr)) : maxDpr;
  const effectiveSettings = {
    ...settings,
    dpr,
    shadows: settings.shadows && !mobileMedium,
    // phone GPUs draw in tiles and smooth edges inside the tile, so a low-end phone's small picture gets smooth edges too
    antialias: lowEnd ? tuned('antialias', true) : settings.antialias && !touchDevice,
  };
  const initialQuality = useRef(settings.quality);
  useEffect(() => {
    if (settings.quality === initialQuality.current) return;
    initialQuality.current = settings.quality;
    try { localStorage.setItem('naija-life-3d.graphics-choice.' + account.id, settings.quality); } catch { /* Apply for this session. */ }
  }, [account.id, settings.quality]);

  // Player position for the HUD, minimap and panels: each reads a throttled snapshot through
  // <WithPlayer> (≤10 Hz, only when it changes), so moving re-renders those, not the whole app and
  // its 3D scene. The camera, lighting and LOD read localPlayerMotion every frame instead.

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

  // Input is available immediately. The world loads after entering or continuing a game.
  useEffect(() => {
    inputManager.init();
    return () => {
      inputManager.destroy();
    };
  }, []);

  // When any menu or modal is open, clear inputs to prevent movement drift (road transitions never pause gameplay)
  const isMenuOpen =
    activeScreen !== 'world' ||
    isPauseOpen ||
    isShopOpen ||
    isPhoneOpen ||
    isMapOpen ||
    isPlayerCardOpen ||
    playerSheetTab !== null ||
    isAdminOpen ||
    isSettingsOpen ||
    isHelpOpen ||
    isReferencesOpen ||
    (travelTo !== null && !roadTravel);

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

  // Always board in chase view. Restore the walking preference after the ride.
  const occupiedVehicle = useVehicleOccupancy();
  const seated = !!occupiedVehicle;
  useEffect(() => {
    if (!seated) return;
    const walkingMode = viewMode.get();
    viewMode.set('third');
    return () => viewMode.set(walkingMode);
  }, [seated]);
  const vehicleView = useMemo(
    () => (occupiedVehicle ? { target: occupiedVehicle.cameraTarget, distance: occupiedVehicle.cameraDistance, heading: occupiedVehicle.heading, live: occupiedVehicle } : null),
    [occupiedVehicle]
  );

  const handleResetPosition = useCallback(() => {
    // in New Dawn Community the start is there, not on Ajesa Street two kilometres away
    setRestorePoint(playerInCommunity() ? { ...NEW_GAME.point, snap: true } : null);
    vehicleOccupancy.reset();
    setResetCounter((c) => c + 1);
    inputManager.resetRequested = true;
  }, []);

  const saveNow = useCallback(() => {
    if (activeLocation.get().phase !== 'ready') return;
    const m = localPlayerMotion;
    const gy = physicsWorld.groundSampler ? physicsWorld.getGroundHeight(m.position.x, m.position.z) : NaN;
    const savedY = vehicleOccupancy.get().occupied && Number.isFinite(gy) ? gy : m.position.y;
    // on the bus its platform; inside a Wuse II place, the spot by its door (never inside a closed room)
    const platform = busSavePoint() ?? interiorSavePoint();
    const next = writeSave({
      location: activeLocation.get().id,
      player: { x: platform?.x ?? m.position.x, y: platform?.y ?? savedY, z: platform?.z ?? m.position.z, yaw: m.rotationY },
      displayName: profile.displayName,
      appearance: profile.appearance,
      roleTitle: profile.roleTitle,
    }, account.id);
    if (next) {
      setSaved(next);
      syncSave(next);
    }
  }, [profile.displayName, profile.appearance, profile.roleTitle, account.id, syncSave]);
  // Autosave while playing (every 10 s, on pagehide / beforeunload / tab hidden).
  useEffect(() => {
    if (activeScreen !== 'world') return;
    const t = setInterval(saveNow, 10000);
    const hide = () => saveNow();
    const onVis = () => { if (document.visibilityState === 'hidden') saveNow(); };
    window.addEventListener('pagehide', hide);
    window.addEventListener('beforeunload', hide);
    document.addEventListener('visibilitychange', onVis);
    return () => {
      clearInterval(t);
      window.removeEventListener('pagehide', hide);
      window.removeEventListener('beforeunload', hide);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, [activeScreen, saveNow]);

  /** Travel: save, unmount the current location, load the destination, then place the player. */
  const travel = useCallback((to: string, point: { x: number; y: number; z: number; yaw?: number; snap?: boolean } | null = null, opts: { road?: boolean; reload?: boolean } = {}) => {
    if (!districtById(to)?.entry) return;
    roadTravelRef.current = !!opts.road;
    setRoadTravel(!!opts.road);
    if (activeScreen === 'world') saveNow();
    setShopPanel(null);
    setIsPauseOpen(false);
    testRoute.stop();
    // by road, the car you sit in comes along: captured before the area changes
    const carried = opts.road ? vehicleCarry.capture(to, (key) => (key === TAXI_KEY ? 'taxi' : vehicleOwnership.get().vehicles.some((v) => v.id === key) || isStreetCarKey(key) ? 'owned' : null)) : (vehicleCarry.clear(), null);
    if (!opts.road) {
      vehicleOccupancy.reset();
      inputManager.clearAllInputs();
    } else {
      // Seamless road crossing: keep held W/Shift/steering inputs alive across the gate.
      vehicleOccupancy.reset();
    }
    setIsMapOpen(false);
    // a taxi ride carried along by road continues; otherwise it can't continue into another area: refunded
    if (carried?.kind === 'taxi') { /* the ride goes on in the other area */ }
    else if (taxiService.get()?.trip.phase === 'riding' || taxiService.get()?.trip.phase === 'boarded') taxiService.abort("The ride couldn't be completed.");
    else taxiService.cancel();
    const reloadHere = !!opts.reload && to === activeLocation.get().id;
    // going to another spot in the area one is in: the player stays put until the fresh load is ready (placed at once,
    // they would fall where no ground is loaded yet, and could slide over the estate's entrance line)
    if (reloadHere) pendingSpotRef.current = point;
    else setRestorePoint(point);
    // Wuse II loads the expansion tiles around where the player will stand before placing them
    // (it stays set until the player is placed: handleWorldReady clears it, as a world mounted during the trip reads it too)
    arrival.set(to === 'wuse-2' && point ? point : null);
    if (to === activeLocation.get().id && !opts.reload) { arrival.set(null); return; }
    if (to === activeLocation.get().id) setWorldVisit((v) => v + 1);
    if (opts.road && taxiService.get()?.trip.phase === 'riding' && carried?.kind !== 'taxi') return; // a journey-screen ride handles its own arrival
    setTravelTo(to);
    activeLocation.set({ id: to, phase: 'loading' });
  }, [activeScreen, saveNow]);
  /** The destination registered its physics: place the player there. */
  const handleWorldReady = useCallback(() => {
    // Resolve outdoor spawn / restored coordinates against the authoritative ground surface
    // while preserving valid indoor saves (e.g. Starter Home interior floor beneath a ceiling).
    const spot = pendingSpotRef.current;
    pendingSpotRef.current = null;
    arrival.set(null); // placed: the next streaming centres on the player
    setRestorePoint((p0) => {
      const p = spot ?? p0;
      if (!p || !physicsWorld.groundSampler) return p;
      const ground = physicsWorld.getGroundHeight(p.x, p.z);
      const ceil = physicsWorld.ceilingAt(p.x, p.z);
      const isValidIndoor = Number.isFinite(ceil) && p.y >= ground - 0.2 && p.y <= ceil;
      if (p.snap || !isValidIndoor) {
        return { ...p, y: ground, snap: false };
      }
      return p;
    });
    activeLocation.set({ phase: 'ready' });
    setTravelTo(null);
    // Use resetCounter (committed alongside the updated spawn prop) instead of racy synchronous resetRequested.
    setResetCounter((c) => c + 1);
  }, []);
  // The estate's entrance road: driving or walking over its line hands over to the other side, with nothing shown.
  useEffect(() => {
    linkTransit.setHandler((c) => travel(c.to, { x: c.x, y: c.y, z: c.z, yaw: c.yaw }, { road: true }));
    // a journey (taxi) that ends in the other area: arrive there by road
    journeyTravel.setHandler((a) => travel(a.to, { x: a.x, y: a.y ?? 0, z: a.z, yaw: a.yaw, snap: a.y == null }, { road: true }));
    return () => { linkTransit.setHandler(null); journeyTravel.setHandler(null); };
  }, [travel]);
  // C (or V in a vehicle / outside Abuja Estate reference view) switches first-person / third-person camera.
  useEffect(() => {
    if (activeScreen !== 'world') return;
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
      const k = e.key.toLowerCase();
      if (!e.repeat && (k === 'c' || (k === 'v' && (!!vehicleOccupancy.get().occupied || activeLocation.get().id !== DEFAULT_DISTRICT)))) {
        viewMode.toggle();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [activeScreen]);
  // Dev/test hook (automated QA): travel and read the location state.
  useEffect(() => {
    if (!import.meta.env.DEV) return;
    (window as unknown as { __naijaLocation: unknown }).__naijaLocation = { get: () => activeLocation.get(), travel: (to: string, point?: { x: number; y: number; z: number; yaw?: number; snap?: boolean }) => { if (point) { travel(to, point, { reload: true }); return; } const same = to === activeLocation.get().id; travel(to); if (same) setResetCounter((c) => c + 1); }, save: () => saveNow(), continue: () => handleContinue() };
  });
  // Abuja Estate mounts synchronously: ready on the next frame.
  useEffect(() => {
    if (location.id === DEFAULT_DISTRICT && location.phase === 'loading') {
      const r = requestAnimationFrame(() => handleWorldReady());
      return () => cancelAnimationFrame(r);
    }
  }, [location, handleWorldReady]);
  /** Continue a saved game: restore the economy, name, appearance, and roleTitle, go to the saved location and position. */
  const handleContinue = useCallback(() => {
    const s = saved;
    if (!s || !applySaveEconomy(s)) { setSaved(null); return; }
    const appearance = s.appearance?.assetId === 'rider'
      ? { ...s.appearance, assetId: 'red_rider', likeness: undefined }
      : s.appearance;
    const defaults = initialProfile.current;
    setProfile({
      ...defaults,
      ...(s.displayName ? { displayName: s.displayName } : {}),
      ...(appearance ? { appearance: { ...defaults.appearance, ...appearance } } : {}),
      ...(s.roleTitle ? { roleTitle: s.roleTitle } : {}),
    });
    savedVehiclePoses.set(s.vehicles ?? {});
    const sameLocation = s.location === activeLocation.get().id;
    const gy = sameLocation && physicsWorld.groundSampler ? physicsWorld.getGroundHeight(s.player.x, s.player.z) : NaN;
    const restoredPlayer = { ...s.player, y: Number.isFinite(gy) ? gy : s.player.y, snap: true };
    travel(s.location, restoredPlayer);
    if (sameLocation) {
      setResetCounter((c) => c + 1);
    }
    setActiveScreen('world');
  }, [saved, travel]);

  function useAccountSave(save: SaveV1) {
    const next = { ...movedWithTheCity(save), savedAt: Date.now() };
    storeAccountSave(account.id, next);
    setSaved(next);
    syncSave(next);
  }

  function manageCharacter() {
    if (!saved) {
      resetGameProgress();
    } else {
      if (!applySaveEconomy(saved)) return;
      const original = saved.appearance ?? initialProfile.current.appearance;
      const appearance = original.assetId === 'rider' ? { ...original, assetId: 'red_rider', likeness: undefined } : original;
      setEditingCharacter({ ...initialProfile.current, displayName: saved.displayName ?? account.username, appearance, roleTitle: saved.roleTitle });
    }
    setActiveScreen('creator');
  }

  useLayoutEffect(() => {
    if (openingSpawnPrepared.current) return;
    openingSpawnPrepared.current = true;
    const point = openingSave?.player ?? NEW_GAME.point;
    localPlayerMotion.position.set(point.x, point.y, point.z);
    if (openingSave) {
      savedVehiclePoses.set(openingSave.vehicles ?? {});
      travel(openingSave.location, { ...openingSave.player, snap: true });
    } else travel(NEW_GAME.location, { ...NEW_GAME.point, snap: true });
  }, [openingSave, travel]);

  // Leave World cleanly disconnects to Welcome Screen (Main Menu)
  const handleLeaveWorld = useCallback(() => {
    saveNow();
    setIsPauseOpen(false);
    setShopPanel(null);
    setIsPhoneOpen(false);
    setIsChatOpen(false);
    setIsPlayerCardOpen(false);
    setPlayerSheetTab(null);
    setIsAdminOpen(false);
    setIsSettingsOpen(false);
    setIsHelpOpen(false);
    testRoute.stop();
    vehicleOccupancy.reset();
    inputManager.clearAllInputs();
    setActiveScreen('welcome');
  }, [saveNow]);

  // Retry after an asset failure: drop the cached failure, load again, remount the avatar.
  const [assetAttempt, setAssetAttempt] = useState(0);
  const handleRetryAssets = useCallback(() => {
    for (const url of [
      CHARACTER_ASSETS.politician_agbada.glbUrl,
      CHARACTER_ASSETS.musician_star.glbUrl,
      CHARACTER_ASSETS.business_mogul.glbUrl,
      CHARACTER_ASSETS.woman_muslim.glbUrl,
      CHARACTER_ASSETS.woman_ankara.glbUrl,
      CHARACTER_ASSETS.amara.glbUrl,
      CHARACTER_ASSETS.zara.glbUrl,
      CHARACTER_ASSETS.kareem.glbUrl,
      CHARACTER_ASSETS.sulex.glbUrl,
      ...Object.values(CHARACTER_ASSETS).filter(a => isNewResident(a.id)).map(a => a.glbUrl),
    ]) {
      if (url) {
        useGLTF.clear(url);
        useGLTF.preload(url);
      }
    }
    setAssetAttempt((a) => a + 1);
  }, []);

  // A new game opens with the player waking on the mattress in their room, once the room is drawn
  const wakeOnEntry = useRef(false);
  const [showHints, setShowHints] = useState(false);
  useEffect(() => {
    if (activeScreen !== 'world' || !wakeOnEntry.current) return;
    const started = performance.now();
    let seen = false; // the player has been at the wake point (before the spawn lands, the position is still the old one)
    const id = window.setInterval(() => {
      const p = localPlayerMotion.position;
      if (slumRoomFloor.y !== null && inSlumRoom(p.x, p.z)) {
        wakeOnEntry.current = false;
        window.clearInterval(id);
        homeRest.request(ROOM_REST_SPOTS.find((r) => r.pose === 'lie')!);
        if (!firstRunHintsSeen(account.id)) setShowHints(true);
      } else {
        // the room can take a while on a slow phone: keep waiting while the player is still where they woke; stop once
        // they have walked off (or been moved), or after two minutes
        const atWake = Math.hypot(p.x - WAKE_POINT.x, p.z - WAKE_POINT.z) < 1.5;
        if (atWake) seen = true;
        if ((seen && !atWake) || performance.now() - started > 120_000) { wakeOnEntry.current = false; window.clearInterval(id); }
      }
    }, 250);
    return () => window.clearInterval(id);
  }, [activeScreen, account.id]);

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
      if (isMapOpen) return; // the map handles its own keys
      if (isSettingsOpen || isHelpOpen || isPlayerCardOpen || playerSheetTab !== null || isAdminOpen || isPhoneOpen || isShopOpen) {
        if (key === 'escape') {
          setShopPanel(null);
          setIsSettingsOpen(false);
          setIsHelpOpen(false);
          setIsPlayerCardOpen(false);
          setPlayerSheetTab(null);
          setIsAdminOpen(false);
          setIsPhoneOpen(false);
        }
        return;
      }
      setIsPauseOpen((open) => !open);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [activeScreen, isSettingsOpen, isHelpOpen, isPlayerCardOpen, playerSheetTab, isAdminOpen, isPhoneOpen, isShopOpen, isMapOpen]);

  const handleOpenPhoneWithApp = (appId: string) => {
    setPhoneInitialApp(appId);
    setIsPhoneOpen(true);
  };


  // Active character: gameplay, mobile controls and help all read its supported actions
  const playerGender = profile.appearance.gender || (profile.roleTitle?.toLowerCase().includes('female') ? 'female' : 'male');
  const playerAssetId = (isNewResident(profile.appearance.assetId) ||
    profile.appearance.assetId === 'politician_agbada' ||
    profile.appearance.assetId === 'musician_star' ||
    profile.appearance.assetId === 'business_mogul' ||
    profile.appearance.assetId === 'woman_muslim' ||
    profile.appearance.assetId === 'amara' || profile.appearance.assetId === 'zara' || profile.appearance.assetId === 'iron_sentinel' || profile.appearance.assetId === 'sulex' || profile.appearance.assetId === 'kareem' || profile.appearance.assetId === 'police_officer' || profile.appearance.assetId === 'young_hustler' || profile.appearance.assetId === 'taxi_driver' || profile.appearance.assetId === 'mama_chidi' || profile.appearance.assetId === 'woman_hustler' || profile.appearance.assetId === 'mask_man' || profile.appearance.assetId === 'shadow_figure' || profile.appearance.assetId === 'gost' || profile.appearance.assetId === 'street_runner' || profile.appearance.assetId === 'ankara_elegance' ||
    profile.appearance.assetId === 'woman_ankara' ||
    profile.appearance.assetId === 'citizen_female'
    ? profile.appearance.assetId
    : playerGender === 'female'
      ? 'woman_muslim'
      : 'politician_agbada') as CharacterAssetId;
  const streetCast = useMemo(() => activeScreen === 'world' ? { family: childPlayer, player: playerAssetId } : null,
    [activeScreen, childPlayer, playerAssetId]);
  const supportedActions = getSupportedActions(resolveCharacterAsset(playerAssetId, playerGender));

  return (
    <ErrorBoundary>
      <div style={{ position: 'relative', width: '100%', height: '100%' }}>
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

        {worldOpened && <div className="webgl-container">
          <Canvas
            frameloop={!showWorld || isMapOpen || wardrobeOpen ? 'never' : 'always'}
            shadows={effectiveSettings.shadows}
            dpr={dpr}
            gl={{
              antialias: effectiveSettings.antialias,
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
              // Synchronous shader error checks stall on the GPU driver at every new shader (measured ~4 s
              // of a Wuse II load): only in development.
              gl.debug.checkShaderErrors = !!import.meta.env.DEV;
              compileOutlivesRemoval(gl);
              // Ensure WebGL clears to sky blue, not black
              gl.setClearColor('#2a72c4', 1);
              scene.background = null; // let sky dome handle the background
            }}
          >
            {adaptiveResolution && activeScreen === 'world' && !isMenuOpen && (
              <PerformanceMonitor
                key={settings.quality}
                iterations={8}
                // a low-end phone holding a steady 30 must not be pushed to a blurrier picture
                bounds={() => lowEnd ? [26, 50] : touchDevice ? [30, 55] : [45, 57]}
                onIncline={() => setAdaptiveDpr((value) => Math.min(maxDpr, Math.max(minDpr, value) + 0.125))}
                onDecline={() => setAdaptiveDpr((value) => Math.min(maxDpr, Math.max(minDpr, value - 0.125)))}
              />
            )}
            <LampPool><CharacterAppearanceContext.Provider value={profile.appearance}><StreetCast.Provider value={streetCast}>
            {/* One location at a time: Abuja Estate (street reconstruction) or a geographic district (lazy chunk). */}
            {location.id === DEFAULT_DISTRICT ? (
              // Abuja Estate unchanged; its GPU resources are freed only when the player travels away
              <DisposeOnLeave name="abuja-estate-world" keep={['fleet-vehicles', 'mission-convoy', 'traffic', 'estate-street-npcs']}>
                <StreetLifeScene
                  shadows={effectiveSettings.shadows}
                  shadowMapSize={settings.shadowMapSize}
                  quality={sceneQuality}
                  focusRef={shadowFocusRef}
                  registerPhysics
                  prewarmLinkAtSpawn={!touchDevice}
                  onAllMounted={opening ? handleEstateMounted : undefined}
                  playActive={activeScreen === 'world'}
                />
              </DisposeOnLeave>
            ) : isLoadableWorld(location.id) ? (() => {
              const SyncWorld = getLoadedWorld(location.id);
              const worldProps = {
                shadows: effectiveSettings.shadows,
                shadowMapSize: settings.shadowMapSize,
                quality: sceneQuality,
                focusRef: shadowFocusRef,
                onReady: handleWorldReady,
                onInitialViewReady: opening ? setWuseViewReady : undefined,
                playActive: activeScreen === 'world',
              };
              return SyncWorld ? (
                <SyncWorld key={'world-' + worldVisit} {...worldProps} />
              ) : (
                <Suspense key={'world-' + worldVisit} fallback={null}>
                  {React.createElement(WORLD_LOADERS[location.id], worldProps)}
                </Suspense>
              );
            })() : null}

            {/* Local Player Character & Controller (halting input when menus are open). Not during character
                creation: the hidden world would load the old or default look (the 10.5 MB politician for a new game)
                while the player is still choosing; the chosen model loads on the location screen instead. */}
            {activeScreen === 'world' && location.id === DEFAULT_DISTRICT && <EstateBus paused={isMenuOpen} />}
            {activeScreen !== 'welcome' && activeScreen !== 'creator' && <LocalPlayer
              family={childPlayer}
              key={'asset-' + assetAttempt}
              motion={localPlayerMotion}
              resetSignal={resetCounter}
              isPaused={isMenuOpen}
              displayName={profile.displayName}
              gender={playerGender}
              shirtColor={profile.appearance.clothingColorTop}
              skinTone={profile.appearance.skinTone}
              assetId={playerAssetId}
              spawn={spawn}

            />}

            {/* Third-person gameplay camera, or the fixed reference-photo camera (V key / dev toolbar) */}
            {cameraMode === 'reference' ? (
              <ReferenceCamera />
            ) : (
              <ThirdPersonCamera bodyScale={isChild(playerAssetId) ? CHILD_HEIGHTS[playerAssetId] / 1.8 : 1} targetPosition={localPlayerMotion.position} resetSignal={resetCounter} vehicleView={vehicleView} resetYaw={spawn.yaw ?? Math.PI} keepPitchOnReset={roadTravel} />
            )}

            {/* Optional exploration test route: beacon + position checks */}
            {location.id === DEFAULT_DISTRICT && <RouteMarkers playerRef={shadowFocusRef} />}
            {/* Delivery job beacon (pickup / drop-off) */}
            {location.id === DEFAULT_DISTRICT && !childPlayer && <JobMarkers />}
            {/* Underworld threats: Street Runner and Mask Man walk up while a shakedown or ambush is open */}
            {activeScreen === 'world' && !childPlayer && <ThreatScene paused={isMenuOpen} />}

            {/* Performance Sampling Monitor & Cinematic Lighting/PBR Enhancer */}
            <GraphicsEnhancer quality={settings.quality} />
            {opening && <OpeningReadiness estate={location.id === DEFAULT_DISTRICT}
              ready={location.phase === 'ready' && (location.id === DEFAULT_DISTRICT ? estateMounted : wuseViewReady)}
              onReady={() => setOpening(false)} />}
            <FrameStatsMonitor onMetricsUpdate={handleMetricsUpdate} />
            {DeviceRecorder && <Suspense fallback={null}><DeviceRecorder screen={activeScreen} opening={opening} location={location.id} phase={location.phase} menu={isMenuOpen} quality={settings.quality} /></Suspense>}
            </StreetCast.Provider></CharacterAppearanceContext.Provider></LampPool>
          </Canvas>
        </div>}

        {/* 1. Fullscreen Screen Flows */}
        {opening && <LoadingOverlay message={'Preparing ' + (inPlot(spawn.x, spawn.z) && location.id === NEW_GAME.location ? COMMUNITY_NAME : districtById(location.id)?.displayName ?? 'the city')} offerReloadOnDelay />}
        {!opening && activeScreen === 'welcome' && (
          <WelcomeScreen
            account={account}
            saved={saved}
            localSave={localSave}
            startInProfile={profileOnMenu}
            onPlay={() => { resetGameProgress(); setActiveScreen('creator'); }}
            onContinue={handleContinue}
            onManageCharacter={manageCharacter}
            onSettings={() => setIsSettingsOpen(true)}
            onUpdateAccount={onUpdateAccount}
            onSignOut={onSignOut}
            onImportSave={() => { if (!saved && localSave) useAccountSave(localSave); }}
          />
        )}

        {activeScreen === 'creator' && (
          <CharacterCreationScreen
            accountId={account.id}
            defaultName={account.username}
            ageRestricted={childAccount}
            editing={editingCharacter}
            onConfirmCharacter={(newProfile) => {
              if (editingCharacter && saved) {
                // Same rule as the editor's look list: an edit never moves a save across the child/adult line.
                if (isChild(newProfile.appearance.assetId) !== isChild(editingCharacter.appearance.assetId)) return;
                useAccountSave({ ...saved, displayName: newProfile.displayName, appearance: newProfile.appearance,
                  roleTitle: newProfile.roleTitle, economy: economy.snapshot() });
                setProfile(newProfile);
                setEditingCharacter(null);
                setProfileOnMenu(true);
                setActiveScreen('welcome');
                return;
              }
              const next = writeSave({ location: NEW_GAME.location, player: WAKE_POINT,
                displayName: newProfile.displayName, appearance: newProfile.appearance, roleTitle: newProfile.roleTitle }, account.id);
              if (next) {
                setSaved(next);
                syncSave(next);
              }
              travel(NEW_GAME.location, { ...WAKE_POINT, snap: true });
              wakeOnEntry.current = true;
              setResetCounter((c) => c + 1); // already in that world: move there now, so its ground loads
              setProfile(newProfile);
              setActiveScreen('world-entry');
            }}
            onCancel={() => { setEditingCharacter(null); setActiveScreen('welcome'); }}
          />
        )}

        {activeScreen === 'welcome' && isSettingsOpen && <div className="account-settings">
          <SettingsModal isOpen onClose={() => setIsSettingsOpen(false)} settings={effectiveSettings} onUpdateSettings={setSettings} />
        </div>}

        {activeScreen === 'world-entry' && (
          <WorldEntryScreen
            citizenName={profile.displayName}
            location={location.id}
            community={location.id === NEW_GAME.location && inPlot(spawn.x, spawn.z)}
            locationReady={location.phase === 'ready'}
            onEnterWorld={handleEnterWorld}
            onRetry={handleRetryAssets}
            retryCount={assetAttempt}
            onLeaveWorld={() => setActiveScreen('welcome')}
          />
        )}

        {!isMenuOpen && location.id === DEFAULT_DISTRICT && <BusPanel />}
        {/* 2. In-World Interactive Experience (when activeScreen === 'world') */}
        {activeScreen === 'world' && childPlayer && <>
          {!isMenuOpen && <MobileControls supportedActions={supportedActions} walkingEnabled={occupiedVehicle?.instanceId !== BUS_KEY} />}
          <FamilyHud location={location.id} paused={isPauseOpen} pause={setIsPauseOpen}
            travel={travel} leave={handleLeaveWorld} reset={handleResetPosition} />
        </>}
        {activeScreen === 'world' && !childPlayer && (
          <>
            <MissionWatcher />
            {/* Mobile Touch Layer */}
            {/* the stick walks; your car has a wheel and pedals; a passenger (taxi) has no controls */}
            <MobileControls supportedActions={supportedActions} walkingEnabled={!occupiedVehicle} />
            {occupiedVehicle?.drivable && occupiedVehicle.driver && <DrivingControls carKey={occupiedVehicle.instanceId} type={occupiedVehicle.type} />}

            {/* HUD Overlay */}
            <div className="ui-overlay">
              <WithPlayer>{(playerTransform) => (<InGameHUD
                citizenName={profile.displayName}
                walletBalance={econ.balance}
                playerTransform={playerTransform}
                onTogglePhone={() => {
                  setPhoneInitialApp(null);
                  setIsPhoneOpen((prev) => !prev);
                }}
                onToggleChat={() => setIsChatOpen((prev) => !prev)}
                onOpenPause={() => setIsPauseOpen(true)}
                onOpenProfile={() => { setIsPhoneOpen(false); setPlayerSheetTab('profile'); }}
                onOpenJobs={() => {
                  setPhoneInitialApp('jobs');
                  setIsPhoneOpen(true);
                }}
                isPhoneOpen={isPhoneOpen}
                isChatOpen={isChatOpen}
                locationLabel={hudArea ?? hudLocationLabel(location.id)}
                estateTools={location.id === DEFAULT_DISTRICT}
                onOpenLocations={() => openMap()}
                vehicleHud={<DrivingHUD touch={touchDevice} />}
                districtHud={location.id === 'wuse-2' && location.phase === 'ready' && (
                  <Suspense fallback={null}>
                    <Wuse2HudLazy playerX={playerTransform.position.x} playerZ={playerTransform.position.z} driving={!!occupiedVehicle?.drivable} />
                  </Suspense>
                )}
              />)}</WithPlayer>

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
                  setPlayerSheetTab('profile');
                }}
                onResetSpawn={() => {
                  setIsPauseOpen(false);
                  handleResetPosition();
                }}
                onLeaveWorld={handleLeaveWorld}
                locationLabel={hudArea ?? hudLocationLabel(location.id)}
                estateTools={location.id === DEFAULT_DISTRICT}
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
              <WithPlayer>{(t) => (<InteractionPrompt
                playerX={t.position.x}
                playerZ={t.position.z}
                enabled={!isMenuOpen}
                onOpenPanel={(p) =>
                  p?.kind === 'map'
                    ? openMap(p.query ?? '')
                    : p?.kind === 'dealership'
                      ? handleOpenPhoneWithApp('dealership')
                      : p?.kind === 'estate'
                        ? (estateFocus.set(p.listingId), handleOpenPhoneWithApp('estate'))
                        : setShopPanel(p)
                }
              />)}</WithPlayer>
              {shopPanel?.kind === 'shelf' && <ShelfPanel shelfId={shopPanel.shelfId} onClose={() => setShopPanel(null)} />}
              {shopPanel?.kind === 'checkout' && (
                <WithPlayer>{(t) => <CheckoutPanel playerX={t.position.x} playerZ={t.position.z} onClose={() => setShopPanel(null)} />}</WithPlayer>
              )}
              {shopPanel?.kind === 'restaurant_order' && (
                <WithPlayer>{(t) => <RestaurantOrderPanel playerX={t.position.x} playerZ={t.position.z} onClose={() => setShopPanel(null)} />}</WithPlayer>
              )}
              {shopPanel?.kind === 'home_storage' && (
                <WithPlayer>{(t) => <StoragePanel playerX={t.position.x} playerZ={t.position.z} where={shopPanel.where} onClose={() => setShopPanel(null)} />}</WithPlayer>
              )}
              {shopPanel?.kind === 'dialogue' && <DialoguePanel dialogueId={shopPanel.dialogueId} onClose={() => setShopPanel(null)} />}
              <ChapterCard enabled={!isMenuOpen && shopPanel === null} />
              {shopPanel?.kind === 'home_bedroom' && (
                <BedroomPanel onClose={() => setShopPanel(null)} />
              )}
              <TaxiPanel />
              <HousingNotices enabled={!isMenuOpen && shopPanel === null && !showHints} />
              {showHints && !isMenuOpen && <FirstRunHints accountId={account.id} touch={touchDevice} onClose={() => setShowHints(false)} />}
              {shopPanel?.kind === 'service' && <ServicePanel placeId={shopPanel.placeId} onClose={() => setShopPanel(null)} onTravel={(to) => travel(to)} />}
              {shopPanel?.kind === 'landmark' && (
                <Suspense fallback={<LoadingOverlay message="Loading this location" onBack={() => setShopPanel(null)} />}>
                  <LandmarkPanel
                    venueId={shopPanel.venueId}
                    onClose={() => setShopPanel(null)}
                    onOpenPhoneApp={handleOpenPhoneWithApp}
                  />
                </Suspense>
              )}
              {shopPanel?.kind === 'restaurant_table' && (
                <WithPlayer>{(t) => <RestaurantTablePanel playerX={t.position.x} playerZ={t.position.z} onClose={() => setShopPanel(null)} />}</WithPlayer>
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
                settings={effectiveSettings}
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
            <WithPlayer>{(playerTransform) => (<PhoneShell
              isOpen={isPhoneOpen}
              onClose={() => setIsPhoneOpen(false)}
              onManageAccount={() => { setProfileOnMenu(true); handleLeaveWorld(); }}
              username={account.username}
              profile={profile}
              initialApp={phoneInitialApp}
              here={{ districtId: location.id, x: playerTransform.position.x, z: playerTransform.position.z, rotationY: playerTransform.rotationY }}
              onGoToDistrict={(id) => { setIsPhoneOpen(false); travel(id); }}
              onOpenMap={(q) => openMap(q)}
              wearer={{ assetId: playerAssetId, gender: playerGender, appearance: profile.appearance, name: profile.displayName, child: childPlayer }}
            />)}</WithPlayer>

            {/* Player sheet: Profile, Bag and Settings tabs (design system) */}
            <PlayerSheet
              tab={playerSheetTab}
              onTab={setPlayerSheetTab}
              onClose={() => setPlayerSheetTab(null)}
              profile={profile}
              username={account.username}
              onManageAccount={() => { setPlayerSheetTab(null); setProfileOnMenu(true); handleLeaveWorld(); }}
              settings={effectiveSettings}
              onUpdateSettings={setSettings}
            />

            {/* Player Card Modal (another player's card; the dev toolbar previews it) */}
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

        {/* Loading transition while a location loads (travel in the world) */}
        <TravelOverlay to={activeScreen === 'world' ? travelTo : null} road={roadTravel} />
        {activeScreen === 'world' && !childPlayer && isMapOpen && (
          <Suspense fallback={<LoadingOverlay message="Opening the map" onBack={() => setIsMapOpen(false)} />}>
            <FullMap initialQuery={mapQuery} onClose={() => setIsMapOpen(false)} onGoToDistrict={(id) => { setIsMapOpen(false); travel(id); }}
              onGoTo={(t) => { setIsMapOpen(false); travel(t.districtId, { x: t.x, y: 0, z: t.z, snap: true }, { reload: true }); }} />
          </Suspense>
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
