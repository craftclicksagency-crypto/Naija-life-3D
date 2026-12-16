import React from 'react';
import { GraphicsSettings } from '../types';
import { SettingsBody } from './SettingsBody';

interface SettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  settings: GraphicsSettings;
  onUpdateSettings: (newSettings: GraphicsSettings) => void;
}

/** Settings panel (pause menu and main menu). The controls themselves live in SettingsBody. */
export const SettingsModal: React.FC<SettingsModalProps> = ({
  isOpen,
  onClose,
  settings,
  onUpdateSettings,
}) => {
  if (!isOpen) return null;

  return (
    <div className="glass-panel ui-interactive settings-panel" role="dialog" aria-label="Settings">
      <div className="ds-sheet-head">
        <h3 className="ds-sheet-title">⚙️ Settings</h3>
        <button type="button" className="ds-close" onClick={onClose} aria-label="Close settings">
          ✕
        </button>
      </div>
      <SettingsBody settings={settings} onUpdateSettings={onUpdateSettings} />
    </div>
  );
};
