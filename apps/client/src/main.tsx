import React, { Suspense, lazy } from 'react';
import ReactDOM from 'react-dom/client';
import { App } from './App';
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

if (import.meta.env.DEV) {
  void import('./dev/canvasRecorder');
  void import('./dev/hudRecorder');
  void import('./dev/testHooks'); // automated browser tests (tests/mobile)
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    {showGeoGreybox && GeoGreyboxScreen ? (
      <Suspense fallback={null}>
        <GeoGreyboxScreen />
      </Suspense>
    ) : showFleetPreview && FleetPreviewScreen ? (
      <Suspense fallback={null}>
        <FleetPreviewScreen />
      </Suspense>
    ) : showVehiclePreview ? (
      <Suspense fallback={null}>
        <VehiclePreviewScreen />
      </Suspense>
    ) : showReferenceView ? (
      <Suspense fallback={null}>
        <ReferenceViewScreen />
      </Suspense>
    ) : showClipPreview ? (
      <Suspense fallback={null}>
        <ClipPreviewScreen />
      </Suspense>
    ) : (
      <App />
    )}
  </React.StrictMode>
);

if (import.meta.env.DEV) { void import('./dev/blenderWorldExport'); }
