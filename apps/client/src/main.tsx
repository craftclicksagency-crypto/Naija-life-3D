import React, { Suspense, lazy } from 'react';
import ReactDOM from 'react-dom/client';
import { GameLauncher } from './GameLauncher';
import { LoadingOverlay } from './ui/LoadingOverlay';
import './index.css';
import { installViewportTracking } from './engine/viewport';

installViewportTracking();

// Dev tool: ?clipPreview audits the character's embedded animation clips.
const ClipPreviewScreen = lazy(() => import('./dev/ClipPreviewScreen').then((m) => ({ default: m.ClipPreviewScreen })));
const showClipPreview = new URLSearchParams(window.location.search).has('clipPreview');
// Dev tool: ?refView compares the street against its reference photo via the reference camera.
const ReferenceViewScreen = lazy(() => import('./dev/ReferenceViewScreen').then((m) => ({ default: m.ReferenceViewScreen })));
const showReferenceView = new URLSearchParams(window.location.search).has('refView');
// Dev tool: ?vehiclePreview checks every vehicle model's scale, facing and ground contact.
const VehiclePreviewScreen = lazy(() => import('./dev/VehiclePreviewScreen').then((m) => ({ default: m.VehiclePreviewScreen })));
const showVehiclePreview = import.meta.env.DEV && new URLSearchParams(window.location.search).has('vehiclePreview');
// Dev tool: ?fleetPreview checks the approved vehicle collection (scale, ground contact, wheel and steering pivots).
const FleetPreviewScreen = import.meta.env.DEV ? lazy(() => import('./dev/FleetPreviewScreen').then((m) => ({ default: m.FleetPreviewScreen }))) : null;
const showFleetPreview = import.meta.env.DEV && new URLSearchParams(window.location.search).has('fleetPreview');
// Dev tool: ?geoGreybox shows the geographic grey-box of the Wuse II benchmark (real map data).
// The DEV guard keeps it, and its map data, out of production builds entirely.
const GeoGreyboxScreen = import.meta.env.DEV ? lazy(() => import('./dev/GeoGreyboxScreen').then((m) => ({ default: m.GeoGreyboxScreen }))) : null;
const showGeoGreybox = import.meta.env.DEV && new URLSearchParams(window.location.search).has('geoGreybox');
// Loopback taxi rehearsal: no production import and no access to game sessions.
const TaxiAuthorityScreen = import.meta.env.DEV ? lazy(() => import('./dev/TaxiAuthorityScreen').then((m) => ({ default: m.TaxiAuthorityScreen }))) : null;
const showTaxiAuthority = import.meta.env.DEV && new URLSearchParams(window.location.search).has('taxiAuthority');
// Dev tool: ?bridgePilot previews the Stage C.4-A elevated interchange pilot against the flat section (not in play).
const BridgePilotScreen = import.meta.env.DEV ? lazy(() => import('./dev/BridgePilotScreen').then((m) => ({ default: m.BridgePilotScreen }))) : null;
const showBridgePilot = import.meta.env.DEV && new URLSearchParams(window.location.search).has('bridgePilot');

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    {showTaxiAuthority && TaxiAuthorityScreen ? (
      <Suspense fallback={<LoadingOverlay message="Loading preview" />}>
        <TaxiAuthorityScreen />
      </Suspense>
    ) : showBridgePilot && BridgePilotScreen ? (
      <Suspense fallback={<LoadingOverlay message="Loading preview" />}>
        <BridgePilotScreen />
      </Suspense>
    ) : showGeoGreybox && GeoGreyboxScreen ? (
      <Suspense fallback={<LoadingOverlay message="Loading preview" />}>
        <GeoGreyboxScreen />
      </Suspense>
    ) : showFleetPreview && FleetPreviewScreen ? (
      <Suspense fallback={<LoadingOverlay message="Loading preview" />}>
        <FleetPreviewScreen />
      </Suspense>
    ) : showVehiclePreview ? (
      <Suspense fallback={<LoadingOverlay message="Loading preview" />}>
        <VehiclePreviewScreen />
      </Suspense>
    ) : showReferenceView ? (
      <Suspense fallback={<LoadingOverlay message="Loading preview" />}>
        <ReferenceViewScreen />
      </Suspense>
    ) : showClipPreview ? (
      <Suspense fallback={<LoadingOverlay message="Loading preview" />}>
        <ClipPreviewScreen />
      </Suspense>
    ) : (
      <GameLauncher />
    )}
  </React.StrictMode>
);
