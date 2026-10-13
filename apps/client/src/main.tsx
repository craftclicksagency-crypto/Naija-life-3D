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

if (import.meta.env.DEV) {
  void import('./dev/canvasRecorder');
  void import('./dev/hudRecorder');
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    {showReferenceView ? (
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
