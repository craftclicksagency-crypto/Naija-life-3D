import React, { Suspense, lazy } from 'react';
import ReactDOM from 'react-dom/client';
import { App } from './App';
import './index.css';

// Dev tool: ?clipPreview audits the character's embedded animation clips.
const ClipPreviewScreen = lazy(() => import('./dev/ClipPreviewScreen').then((m) => ({ default: m.ClipPreviewScreen })));
const showClipPreview = new URLSearchParams(window.location.search).has('clipPreview');

if (import.meta.env.DEV) {
  void import('./dev/canvasRecorder');
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    {showClipPreview ? (
      <Suspense fallback={null}>
        <ClipPreviewScreen />
      </Suspense>
    ) : (
      <App />
    )}
  </React.StrictMode>
);
