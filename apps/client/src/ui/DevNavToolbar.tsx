import React, { useState } from 'react';

export type AppActiveScreen = 'world' | 'welcome' | 'creator' | 'world-entry';

interface DevNavToolbarProps {
  currentScreen: AppActiveScreen;
  onSelectScreen: (screen: AppActiveScreen) => void;
  onOpenPhoneApp: (appId: string) => void;
  onOpenPlayerCard: () => void;
  onOpenAdmin: () => void;
  onOpenReferences?: () => void;
  /** Toggles the fixed reference-photo camera (also the V key). */
  onToggleReferenceCamera?: () => void;
  isReferenceCamera?: boolean;
}

export const DevNavToolbar: React.FC<DevNavToolbarProps> = ({
  currentScreen,
  onSelectScreen,
  onOpenPhoneApp,
  onOpenPlayerCard,
  onOpenAdmin,
  onOpenReferences,
  onToggleReferenceCamera,
  isReferenceCamera = false,
}) => {
  const [isCollapsed, setIsCollapsed] = useState(false);

  return (
    <div className="dev-toolbar">
      <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
        <span
          style={{
            fontSize: '0.64rem',
            fontWeight: 800,
            color: '#f5a623',
            background: 'rgba(245, 166, 35, 0.2)',
            padding: '2px 6px',
            borderRadius: '4px',
            letterSpacing: '0.04em',
          }}
        >
          UI PREVIEW
        </span>

        {!isCollapsed && (
          <>
            <button
              className={`dev-nav-btn ${currentScreen === 'world' ? 'active' : ''}`}
              onClick={() => onSelectScreen('world')}
            >
              🕹️ 3D World
            </button>

            <button
              className={`dev-nav-btn ${currentScreen === 'welcome' ? 'active' : ''}`}
              onClick={() => onSelectScreen('welcome')}
            >
              🖥️ Welcome Flow
            </button>

            <button
              className={`dev-nav-btn ${currentScreen === 'creator' ? 'active' : ''}`}
              onClick={() => onSelectScreen('creator')}
            >
              🎨 Character Creator
            </button>

            <button
              className={`dev-nav-btn ${currentScreen === 'world-entry' ? 'active' : ''}`}
              onClick={() => onSelectScreen('world-entry')}
            >
              🗺️ World Entry
            </button>

            <button
              className="dev-nav-btn"
              onClick={() => {
                onSelectScreen('world');
                onOpenPhoneApp('wallet');
              }}
            >
              💳 Phone: Wallet
            </button>

            <button
              className="dev-nav-btn"
              onClick={() => {
                onSelectScreen('world');
                onOpenPhoneApp('jobs');
              }}
            >
              💼 Phone: Jobs
            </button>

            <button
              className="dev-nav-btn"
              onClick={() => {
                onSelectScreen('world');
                onOpenPlayerCard();
              }}
            >
              👤 Player Card
            </button>

            <button
              className="dev-nav-btn"
              onClick={() => {
                onSelectScreen('world');
                onOpenAdmin();
              }}
            >
              🛡️ Admin
            </button>

            {onOpenReferences && (
              <button
                className="dev-nav-btn"
                onClick={onOpenReferences}
                style={{ color: '#00d67d' }}
              >
                📸 Photo References
              </button>
            )}

            {onToggleReferenceCamera && (
              <button
                className={`dev-nav-btn ${isReferenceCamera ? 'active' : ''}`}
                onClick={onToggleReferenceCamera}
                title="Show the street from the reference photo's viewpoint (V)"
              >
                🎥 {isReferenceCamera ? 'Gameplay Cam' : 'Reference Cam'}
              </button>
            )}

            <button
              className="dev-nav-btn"
              onClick={async () => {
                if ((window as any).__exportCityGlb) {
                  try {
                    const res = await (window as any).__exportCityGlb();
                    if (res && res.success) {
                      if (res.downloadUrl) {
                        const link = document.createElement('a');
                        link.href = res.downloadUrl;
                        link.download = 'wuse_2_city.glb';
                        document.body.appendChild(link);
                        link.click();
                        document.body.removeChild(link);
                      }
                      alert(`City exported to GLB successfully! Saved to project root & public/models/wuse_2_city.glb (${(res.size / 1024 / 1024).toFixed(2)} MB)`);
                    } else {
                      alert('Export failed: ' + (res?.error || 'Unknown error'));
                    }
                  } catch (e: any) {
                    alert('Error exporting city: ' + (e?.message || e));
                  }
                } else {
                  alert('Please switch to 3D World first to initialize the city scene.');
                }
              }}
              style={{ color: '#38bdf8', fontWeight: 600 }}
              title="Download full 3D Wuse Streetscape as standalone .GLB file"
            >
              💾 Export City (.GLB)
            </button>
          </>
        )}

        <button
          onClick={() => setIsCollapsed((c) => !c)}
          style={{
            background: 'none',
            border: 'none',
            color: '#cbd5e1',
            cursor: 'pointer',
            fontSize: '0.74rem',
            padding: '2px 6px',
          }}
          title={isCollapsed ? 'Expand UI Preview Toolbar' : 'Collapse Toolbar'}
        >
          {isCollapsed ? '▶ Show Preview Modes' : '◀'}
        </button>
      </div>
    </div>
  );
};
