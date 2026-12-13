import { useEffect, useState } from 'react';

interface LoadingOverlayProps {
  message: string;
  onBack?: () => void;
  onReload?: () => void;
  offerReloadOnDelay?: boolean;
}

export function LoadingOverlay({ message, onBack, onReload, offerReloadOnDelay }: LoadingOverlayProps) {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    if (!offerReloadOnDelay) return;
    const timer = window.setTimeout(() => setSlow(true), 12000);
    return () => window.clearTimeout(timer);
  }, [offerReloadOnDelay]);

  return (
    <div className="boot-splash">
      <strong>NAIJA <span>LIFE</span></strong>
      <p role="status">{message}</p>
      {(onReload || slow) && <button type="button" onClick={onReload ?? (() => location.reload())}>Reload</button>}
      {onBack && <button type="button" onClick={onBack}>Back</button>}
    </div>
  );
}
