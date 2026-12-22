import React, { Suspense, useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { DEFAULT_DISTRICT, districtById } from '@naija-life/shared';
import { activeLocation, useActiveLocation } from './world/activeLocation';
import { vehicleDriving } from './gameplay/vehicleDriving';
import { WORLD_LOADERS, Wuse2HudLazy, getLoadedWorld, isLoadableWorld } from './world/worldLoaders';
import { readSave, writeSave, applySaveEconomy, savedVehiclePoses, type SaveV1 } from './gameplay/saveGame';
import { ServicePanel } from './ui/ServicePanel';
import { LandmarkPanel } from './ui/LandmarkPanel';
import { TravelOverlay } from './ui/TravelUI';
import { FullMap } from './ui/map/FullMap';
import { TaxiPanel } from './ui/map/TaxiPanel';
import { DrivingHUD } from './ui/DrivingHUD';
import { journeyTravel, taxiService } from './gameplay/localTransport';
import { physicsWorld } from './engine/physics/collision';
import { linkTransit, preloadWuse2 } from './world/link/LinkWatcher';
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
import { CHARACTER_ASSETS, type CharacterAssetId, getSupportedActions, resolveCharacterAsset } from './character/config/characterAssets';
import { useGLTF } from '@react-three/drei';
import { StreetLifeScene } from './world/streetlife/StreetLifeScene';
import { ReferenceCamera } from './world/streetlife/ReferenceCamera';
import { spawnPoint } from './world/streetlife/layout';

const STREET_SPAWN = spawnPoint();
/** Spawn of a location: the registry's first spawn, or the Abuja Estate street spawn. */
const spawnOf = (id: string) => { const s = districtById(id)?.spawns[0]; return s ? { x: s.x, y: s.y, z: s.z } : STREET_SPAWN; };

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
import { BedroomPanel, StoragePanel } from './ui/HomePanels';
import type { OpenPanel } from './gameplay/interactions';
import { InteractionPrompt } from './ui/GameplayHUD';
import { economy, useEconomy } from './gameplay/demoEconomy';
import { testRoute } from './world/streetlife/testRoute';
import { DevNavToolbar, AppActiveScreen } from './ui/DevNavToolbar';
import { ReferencesModal } from './ui/ReferencesModal';
import { ErrorBoundary } from './ui/ErrorBoundary';
import { GraphicsSettings, DevMetrics, GRAPHICS_PRESETS, GraphicsQuality } from './types';
import { GraphicsEnhancer } from './engine/scene/GraphicsEnhancer';
import { vehicleCarry } from './gameplay/vehicleCarry';
import { TAXI_KEY } from './gameplay/taxiCar';
import { vehicleOwnership } from './gameplay/vehicleOwnership';
import { isStreetCarKey, restoreStreetFleet } from './world/vehicles/FleetVehicles';
import { placementById } from './world/vehicles/vehiclePlacements';
import { fleetSpecOf } from './world/vehicles/fleet';
import { abujaNet } from './world/link/networkStore';
import { authoritativeGameClient, useAuthoritativeSession } from './gameplay/authoritativeGameClient';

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

  // ---- Location system (world registry): one location mounted at a time; Abuja Estate by default.
  const location = useActiveLocation();
  const [travelTo, setTravelTo] = useState<string | null>(null);
  /** Where the player is placed on the next reset: a saved position, else the location's spawn. */
  const [restorePoint, setRestorePoint] = useState<{ x: number; y: number; z: number; yaw?: number; snap?: boolean } | null>(null);
  // the last area change was by road (Estate Link): keep the view, show the road banner
  const [roadTravel, setRoadTravel] = useState(false);
  const roadTravelRef = useRef(false);
  const [roadBanner, setRoadBanner] = useState<string | null>(null);
  const roadBannerTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const spawn = useMemo((): { x: number; y: number; z: number; yaw?: number } => restorePoint ?? spawnOf(location.id), [restorePoint, location.id]);
  const [saved, setSaved] = useState<SaveV1 | null>(() => readSave());
  const sessionToken = useAuthoritativeSession();
  const [onlineSave,setOnlineSave] = useState<{location:string; savedAt:number} | null>(null);
  const restoring = useRef(false);
  const priorSession = useRef(sessionToken);
  useEffect(() => {
    if (priorSession.current && priorSession.current !== sessionToken) {
      economy.reset();
      restoreStreetFleet();
      vehicleOccupancy.reset();
      inputManager.clearAllInputs();
      setRestorePoint(null);
      setActiveScreen('welcome');
    }
    priorSession.current = sessionToken;
  }, [sessionToken]);
  useEffect(() => {
    let cancelled = false;
    setOnlineSave(null);
    if (sessionToken && activeScreen === 'world-entry') {
      void authoritativeGameClient.checkpoint().then(result => {
        if (!cancelled && result.ok) setOnlineSave(result.checkpoint);
      }).catch(() => { if (!cancelled) console.warn('Checkpoint lookup failed'); });
    }
    return () => { cancelled = true; };
  }, [sessionToken,activeScreen]);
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
      if (e.key.toLowerCase() === 'v' && !vehicleOccupancy.get().occupied && activeLocation.get().id === DEFAULT_DISTRICT) {
        setCameraMode((m) => (m === 'follow' ? 'reference' : 'follow'));
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // Graphics Settings (default 'high' on desktop, 'medium' on touch/mobile)
  const [settings, setSettings] = useState<GraphicsSettings>(() => {
    const isTouch = typeof window !== 'undefined' && Boolean(window.matchMedia?.('(pointer: coarse)').matches);
    const preset = GRAPHICS_PRESETS[isTouch ? 'medium' : 'high'];
    return {
      ...preset,
      dpr: Math.min(window.devicePixelRatio || 1, preset.dpr, 1.5),
    };
  });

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

  // Initialize Input Manager & background pre-warming on App boot
  useEffect(() => {
    inputManager.init();
    const timer = setTimeout(() => {
      setIsLoading(false);
    }, 600);

    // Asynchronously pre-warm Wuse II geo JSON, citizen rig, and active fleet GLBs after Welcome screen paints
    const warmTimer = setTimeout(() => {
      void abujaNet.load().catch(() => undefined);
      for (const u of ['/geo/wuse-2.json', '/geo/streets/wuse-2.json', '/geo/features/wuse-2.json', '/geo/tiles/index.json']) {
        void fetch(u).catch(() => undefined);
      }
      for (const url of [
        CHARACTER_ASSETS.politician_agbada.glbUrl,
        CHARACTER_ASSETS.musician_star.glbUrl,
        CHARACTER_ASSETS.business_mogul.glbUrl,
        CHARACTER_ASSETS.woman_muslim.glbUrl,
        CHARACTER_ASSETS.woman_ankara.glbUrl,
      ]) {
        if (url) useGLTF.preload(url);
      }
      for (const id of ['w201_1982', 'm3_e36', 'gr_corolla_2023', 'firebird_1970']) {
        const spec = fleetSpecOf(id);
        if (spec?.files.far) useGLTF.preload(spec.files.far);
        if (spec?.files.mid) useGLTF.preload(spec.files.mid);
      }
    }, 800);

    const chunkTimer = setTimeout(() => {
      void preloadWuse2();
    }, 1200);

    return () => {
      clearTimeout(timer);
      clearTimeout(warmTimer);
      clearTimeout(chunkTimer);
      if (roadBannerTimerRef.current) clearTimeout(roadBannerTimerRef.current);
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

  // Taxi passenger boarding: automatically switch to third-person exterior camera so the player
  // sees the character approach, board, and sit in the rear seat. Drivers keep their camera mode
  // (starting in first-person cockpit view by default; toggleable anytime via V).
  const occupiedVehicle = useVehicleOccupancy();
  useEffect(() => {
    if (activeScreen !== 'world' || !sessionToken || location.phase !== 'ready') return;
    return authoritativeGameClient.startPositionSync(
      () => {
        const pose = occupiedVehicle && isStreetCarKey(occupiedVehicle.instanceId)
          ? placementById(occupiedVehicle.instanceId)?.world : null;
        if (occupiedVehicle && isStreetCarKey(occupiedVehicle.instanceId)) return pose ?? null;
        return {x:localPlayerMotion.position.x,z:localPlayerMotion.position.z,yaw:localPlayerMotion.rotationY};
      },
      1000,
      () => ({ districtId: location.id, vehicleId: occupiedVehicle?.instanceId ?? null }),
      (position) => {
        if (position.districtId !== activeLocation.get().id ||
            vehicleOccupancy.get().occupied?.instanceId !== occupiedVehicle?.instanceId) return;
        if (occupiedVehicle && isStreetCarKey(occupiedVehicle.instanceId)) {
          const pose = placementById(occupiedVehicle.instanceId)?.world;
          if (pose) vehicleDriving.place(occupiedVehicle.instanceId,position.x,position.z,position.yaw ?? pose.yaw);
          return;
        }
        localPlayerMotion.position.x = position.x;
        localPlayerMotion.position.z = position.z;
      },
    );
  }, [sessionToken, activeScreen, location.phase, location.id, occupiedVehicle?.instanceId]);
  const prevOccupiedKeyRef = useRef<string | null>(null);
  useEffect(() => {
    const key = occupiedVehicle ? `${occupiedVehicle.instanceId}:${occupiedVehicle.seat}` : null;
    if (key && key !== prevOccupiedKeyRef.current && occupiedVehicle && !occupiedVehicle.driver) {
      viewMode.set('third');
    }
    prevOccupiedKeyRef.current = key;
  }, [occupiedVehicle]);
  const vehicleView = useMemo(
    () => (occupiedVehicle ? { target: occupiedVehicle.cameraTarget, distance: occupiedVehicle.cameraDistance, heading: occupiedVehicle.heading, live: occupiedVehicle } : null),
    [occupiedVehicle]
  );

  const handleResetPosition = useCallback(() => {
    setRestorePoint(null);
    vehicleOccupancy.reset();
    setResetCounter((c) => c + 1);
    inputManager.resetRequested = true;
  }, []);

  const saveNow = useCallback(() => {
    if (activeLocation.get().phase !== 'ready') return;
    // Authenticated movement commits a checkpoint on each accepted sync.
    if (sessionToken || authoritativeGameClient.authenticated) return;
    const m = localPlayerMotion;
    const gy = physicsWorld.groundSampler ? physicsWorld.getGroundHeight(m.position.x, m.position.z) : NaN;
    const savedY = vehicleOccupancy.get().occupied && Number.isFinite(gy) ? gy : m.position.y;
    if (writeSave({
      location: activeLocation.get().id,
      player: { x: m.position.x, y: savedY, z: m.position.z, yaw: m.rotationY },
      displayName: profile.displayName,
      appearance: profile.appearance,
      roleTitle: profile.roleTitle,
    })) setSaved(readSave());
  }, [sessionToken, profile.displayName, profile.appearance, profile.roleTitle]);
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
  const travel = useCallback(async (to: string, point: { x: number; y: number; z: number; yaw?: number; snap?: boolean } | null = null, opts: { road?: boolean } = {}) => {
    if (!districtById(to)?.entry) return;
    if (activeScreen === 'world' && authoritativeGameClient.authenticated && to !== location.id) {
      const token = authoritativeGameClient.getToken();
      if (!opts.road || !point) {
        window.alert('Use Estate Link Road to travel between districts.');
        return;
      }
      try {
        const permit = await authoritativeGameClient.prepareDistrictTransition(to, location.id);
        if (token !== authoritativeGameClient.getToken()) return;
        if (!permit.ok) { window.alert(permit.message); return; }
        const crossing = await authoritativeGameClient.updatePosition(point.x,point.z,to,vehicleOccupancy.get().occupied?.instanceId ?? null,point.yaw);
        if (token !== authoritativeGameClient.getToken()) return;
        if (!crossing.ok) { window.alert(crossing.message); return; }
      } catch {
        window.alert('Unable to confirm travel. Reconnect and continue from your checkpoint.');
        return;
      }
    }
    roadTravelRef.current = !!opts.road;
    setRoadTravel(!!opts.road);
    if (opts.road) {
      if (roadBannerTimerRef.current) clearTimeout(roadBannerTimerRef.current);
      setRoadBanner(to === 'wuse-2' ? '📍 Wuse II, Abuja' : '📍 Abuja Estate');
      roadBannerTimerRef.current = setTimeout(() => setRoadBanner(null), 2500);
    } else {
      setRoadBanner(null);
    }
    if (activeScreen === 'world') saveNow();
    setShopPanel(null);
    setIsPauseOpen(false);
    testRoute.stop();
    // by road, the car you sit in comes along (Estate Link): captured before the area changes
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
    setRestorePoint(point);
    // Wuse II loads the expansion tiles around where the player will stand before placing them
    arrival.set(to === 'wuse-2' && point ? point : null);
    if (to === activeLocation.get().id) return;
    if (opts.road && taxiService.get()?.trip.phase === 'riding' && carried?.kind !== 'taxi') return; // a journey-screen ride handles its own arrival
    setTravelTo(to);
    activeLocation.set({ id: to, phase: 'loading' });
  }, [activeScreen, location.id, saveNow]);
  /** The destination registered its physics: place the player there. */
  const handleWorldReady = useCallback(() => {
    // Resolve outdoor spawn / restored coordinates against the authoritative ground surface
    // while preserving valid indoor saves (e.g. Starter Home interior floor beneath a ceiling).
    setRestorePoint((p) => {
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
  // The Estate Link: crossing its gate hands over to the other area by road.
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
    (window as unknown as { __naijaLocation: unknown }).__naijaLocation = { get: () => activeLocation.get(), travel: (to: string) => travel(to), save: () => saveNow(), continue: () => handleContinue() };
  });
  // Abuja Estate mounts synchronously: ready on the next frame.
  useEffect(() => {
    if (location.id === DEFAULT_DISTRICT && location.phase === 'loading') {
      const r = requestAnimationFrame(() => handleWorldReady());
      return () => cancelAnimationFrame(r);
    }
  }, [location, handleWorldReady]);
  /** Continue a saved game: restore the economy, name, appearance, and roleTitle, go to the saved location and position. */
  const handleContinue = useCallback(async () => {
    if (sessionToken) {
      if (restoring.current) return;
      restoring.current = true;
      try {
        const result = await authoritativeGameClient.checkpoint();
        if (sessionToken !== authoritativeGameClient.getToken()) return;
        if (!result.ok) throw new Error(result.message);
        const { checkpoint, account, transactions, dineIn } = result;
        const resumed = await authoritativeGameClient.saveCheckpoint(checkpoint.revision,true);
        if (sessionToken !== authoritativeGameClient.getToken()) return;
        if (!resumed.ok) throw new Error(resumed.message);
        const point = resumed.checkpoint.player;
        const same = checkpoint.location === activeLocation.get().id;
        const ground = same && physicsWorld.groundSampler ? physicsWorld.getGroundHeight(point.x,point.z) : NaN;
        const refund = resumed.taxiRefund;
        economy.restoreAccount(refund ? {...account,wallet:refund.balance} : account,
          refund ? [refund.transaction,...transactions] : transactions,dineIn);
        setProfile(p => ({...p,accountId:account.id,displayName:account.displayName,
          appearance:{...p.appearance,skinTone:account.profile?.skinTone ?? p.appearance.skinTone,
            clothingColorTop:account.profile?.clothColor ?? p.appearance.clothingColorTop}}));
        savedVehiclePoses.set({});
        vehicleOccupancy.reset();
        restoreStreetFleet(resumed.checkpoint);
        inputManager.clearAllInputs();
        await travel(checkpoint.location,{...point,y:Number.isFinite(ground) ? ground : spawnOf(checkpoint.location).y,snap:true});
        if (same) setResetCounter(c => c+1);
        setActiveScreen('world');
      } catch {
        window.alert('Could not restore your online checkpoint. Check your connection and sign-in, then retry.');
      } finally { restoring.current = false; }
      return;
    }
    const s = readSave();
    if (!s || !applySaveEconomy(s)) { setSaved(null); return; }
    setProfile((p) => ({
      ...p,
      ...(s.displayName ? { displayName: s.displayName } : {}),
      ...(s.appearance ? { appearance: { ...p.appearance, ...s.appearance } } : {}),
      ...(s.roleTitle ? { roleTitle: s.roleTitle } : {}),
    }));
    savedVehiclePoses.set(s.vehicles);
    const sameLocation = s.location === activeLocation.get().id;
    const gy = sameLocation && physicsWorld.groundSampler ? physicsWorld.getGroundHeight(s.player.x, s.player.z) : NaN;
    const restoredPlayer = { ...s.player, y: Number.isFinite(gy) ? gy : s.player.y, snap: true };
    travel(s.location, restoredPlayer);
    if (sameLocation) {
      setResetCounter((c) => c + 1);
    }
    setActiveScreen('world');
  }, [sessionToken,travel]);

  // Leave World cleanly disconnects to Welcome Screen (Main Menu)
  const handleLeaveWorld = useCallback(() => {
    saveNow();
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
    ]) {
      if (url) {
        useGLTF.clear(url);
        useGLTF.preload(url);
      }
    }
    setAssetAttempt((a) => a + 1);
  }, []);

  const handleEnterWorld = useCallback(() => {
    if (sessionToken) { void handleContinue(); return; }
    // Every entry starts at the spawn, on foot, with a clean input state.
    vehicleOccupancy.reset();
    inputManager.clearAllInputs();
    setResetCounter((c) => c + 1);
    inputManager.resetRequested = true;
    setActiveScreen('world');
  }, [sessionToken,handleContinue]);

  // Esc / P: close the topmost panel, otherwise toggle the pause menu.
  useEffect(() => {
    if (activeScreen !== 'world') return;
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) return;
      const key = e.key.toLowerCase();
      if (key !== 'escape' && key !== 'p') return;
      if (isMapOpen) return; // the map handles its own keys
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
  }, [activeScreen, isSettingsOpen, isHelpOpen, isPlayerCardOpen, isAdminOpen, isPhoneOpen, isShopOpen, isMapOpen]);

  const handleOpenPhoneWithApp = (appId: string) => {
    setPhoneInitialApp(appId);
    setIsPhoneOpen(true);
  };


  // Active character: gameplay, mobile controls and help all read its supported actions
  const playerGender = profile.appearance.gender || (profile.roleTitle?.toLowerCase().includes('female') ? 'female' : 'male');
  const playerAssetId = (profile.appearance.assetId === 'politician_agbada' ||
    profile.appearance.assetId === 'musician_star' ||
    profile.appearance.assetId === 'business_mogul' ||
    profile.appearance.assetId === 'woman_muslim' ||
    profile.appearance.assetId === 'woman_ankara' ||
    profile.appearance.assetId === 'citizen_female'
    ? profile.appearance.assetId
    : playerGender === 'female'
      ? 'woman_muslim'
      : 'politician_agbada') as CharacterAssetId;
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
            frameloop={isMapOpen ? 'never' : 'always'}
            shadows={settings.shadows}
            // Cap GPU fill-rate to [1, 1.5] (and 1 on Low) so mobile stays 30–60 FPS without overheating.
            dpr={settings.quality === 'low' ? 1 : [1, Math.min(1.5, settings.dpr)]}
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
              // Synchronous shader error checks stall on the GPU driver at every new shader (measured ~4 s
              // of a Wuse II load): only in development.
              gl.debug.checkShaderErrors = !!import.meta.env.DEV;
              // Ensure WebGL clears to sky blue, not black
              gl.setClearColor('#2a72c4', 1);
              scene.background = null; // let sky dome handle the background
            }}
          >
            {/* One location at a time: Abuja Estate (street reconstruction) or a geographic district (lazy chunk). */}
            {location.id === DEFAULT_DISTRICT ? (
              // Abuja Estate unchanged; its GPU resources are freed only when the player travels away
              <DisposeOnLeave name="abuja-estate-world" keep={['fleet-vehicles', 'mission-convoy', 'traffic', 'estate-street-npcs']}>
                <StreetLifeScene
                  shadows={settings.shadows}
                  shadowMapSize={settings.shadowMapSize}
                  quality={settings.quality}
                  focusRef={shadowFocusRef}
                  registerPhysics
                />
              </DisposeOnLeave>
            ) : isLoadableWorld(location.id) ? (() => {
              const SyncWorld = getLoadedWorld(location.id);
              const worldProps = {
                shadows: settings.shadows,
                shadowMapSize: settings.shadowMapSize,
                quality: settings.quality,
                focusRef: shadowFocusRef,
                onReady: handleWorldReady,
              };
              return SyncWorld ? (
                <SyncWorld {...worldProps} />
              ) : (
                <Suspense fallback={null}>
                  {React.createElement(WORLD_LOADERS[location.id], worldProps)}
                </Suspense>
              );
            })() : null}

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
              spawn={spawn}

            />

            {/* Third-person gameplay camera, or the fixed reference-photo camera (V key / dev toolbar) */}
            {cameraMode === 'reference' ? (
              <ReferenceCamera />
            ) : (
              <ThirdPersonCamera targetPosition={localPlayerMotion.position} resetSignal={resetCounter} vehicleView={vehicleView} resetYaw={spawn.yaw ?? Math.PI} keepPitchOnReset={roadTravel} />
            )}

            {/* Optional exploration test route: beacon + position checks */}
            {location.id === DEFAULT_DISTRICT && <RouteMarkers playerRef={shadowFocusRef} />}
            {/* Delivery job beacon (pickup / drop-off) */}
            {location.id === DEFAULT_DISTRICT && <JobMarkers />}

            {/* Performance Sampling Monitor & Cinematic Lighting/PBR Enhancer */}
            <GraphicsEnhancer quality={settings.quality} />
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
              setRestorePoint(null);
              setProfile(newProfile);
              setActiveScreen('world-entry');
            }}
            onCancel={() => setActiveScreen('welcome')}
          />
        )}

        {activeScreen === 'world-entry' && (
          <WorldEntryScreen
            citizenName={profile.displayName}
            location={location.id}
            onSelectLocation={(id) => travel(id)}
            locationReady={location.phase === 'ready'}
            saved={sessionToken ? onlineSave : saved ? { location: saved.location, savedAt: saved.savedAt } : null}
            onContinue={handleContinue}
            onEnterWorld={handleEnterWorld}
            onRetry={handleRetryAssets}
            retryCount={assetAttempt}
            onLeaveWorld={() => setActiveScreen('welcome')}
          />
        )}

        {/* 2. In-World Interactive Experience (when activeScreen === 'world') */}
        {activeScreen === 'world' && (
          <>
            <MissionWatcher />
            {/* Mobile Touch Layer */}
            {/* the stick walks, or drives your car; a passenger (taxi) has no controls */}
            <MobileControls supportedActions={supportedActions} walkingEnabled={!occupiedVehicle || (occupiedVehicle.drivable && occupiedVehicle.driver)} />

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
                onOpenJobs={() => {
                  setPhoneInitialApp('jobs');
                  setIsPhoneOpen(true);
                }}
                isPhoneOpen={isPhoneOpen}
                isChatOpen={isChatOpen}
                locationLabel={districtById(location.id)?.displayName ?? 'Abuja Estate'}
                estateTools={location.id === DEFAULT_DISTRICT}
                onOpenLocations={() => openMap()}
                roadBanner={roadBanner}
              />)}</WithPlayer>
              {location.id === 'wuse-2' && location.phase === 'ready' && (
                <Suspense fallback={null}>
                  <WithPlayer>{(t) => <Wuse2HudLazy playerX={t.position.x} playerZ={t.position.z} driving={!!occupiedVehicle?.drivable} />}</WithPlayer>
                </Suspense>
              )}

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
                onSignOut={() => { void authoritativeGameClient.logout(); handleLeaveWorld(); }}
                locationLabel={districtById(location.id)?.displayName ?? 'Abuja Estate'}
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
                <WithPlayer>{(t) => <StoragePanel playerX={t.position.x} playerZ={t.position.z} onClose={() => setShopPanel(null)} />}</WithPlayer>
              )}
              {shopPanel?.kind === 'home_bedroom' && (
                <BedroomPanel onClose={() => setShopPanel(null)} />
              )}
              <TaxiPanel />
              <DrivingHUD touch={typeof window !== 'undefined' && window.matchMedia?.('(pointer: coarse)').matches} />
              {shopPanel?.kind === 'service' && <ServicePanel placeId={shopPanel.placeId} onClose={() => setShopPanel(null)} onTravel={(to) => travel(to)} />}
              {shopPanel?.kind === 'landmark' && (
                <LandmarkPanel
                  venueId={shopPanel.venueId}
                  onClose={() => setShopPanel(null)}
                  onOpenPhoneApp={handleOpenPhoneWithApp}
                />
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
            <WithPlayer>{(playerTransform) => (<PhoneShell
              isOpen={isPhoneOpen}
              onClose={() => setIsPhoneOpen(false)}
              profile={profile}
              initialApp={phoneInitialApp}
              here={{ districtId: location.id, x: playerTransform.position.x, z: playerTransform.position.z, rotationY: playerTransform.rotationY }}
              onGoToDistrict={(id) => { setIsPhoneOpen(false); travel(id); }}
              onOpenMap={(q) => openMap(q)}
            />)}</WithPlayer>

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

        {/* Loading transition while a location loads (travel in the world) */}
        <TravelOverlay to={activeScreen === 'world' ? travelTo : null} road={roadTravel} />
        {activeScreen === 'world' && isMapOpen && <FullMap initialQuery={mapQuery} onClose={() => setIsMapOpen(false)} onGoToDistrict={(id) => { setIsMapOpen(false); travel(id); }} />}

        {/* Realistic Visual References Modal */}
        <ReferencesModal
          isOpen={isReferencesOpen}
          onClose={() => setIsReferencesOpen(false)}
        />
      </div>
    </ErrorBoundary>
  );
};
