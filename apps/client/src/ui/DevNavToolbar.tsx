import React, { useState } from 'react';

export type AppActiveScreen = 'world' | 'welcome' | 'creator' | 'world-entry';

interface DevNavToolbarProps {
  currentScreen: AppActiveScreen;
  onSelectScreen: (screen: AppActiveScreen) => void;
  onOpenPhoneApp: (appId: string) => void;
  onOpenPlayerCard: () => void;
  onOpenAdmin: () => void;
}

export const DevNavToolbar: React.FC<DevNavToolbarProps> = ({
  currentScreen,
  onSelectScreen,
  onOpenPhoneApp,
  onOpenPlayerCard,
  onOpenAdmin,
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
