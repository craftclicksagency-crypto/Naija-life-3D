import React from 'react';
import { GRAPHICS_PRESETS, GraphicsQuality, GraphicsSettings } from '../types';
import { lowEnd } from '../engine/deviceProfile';
import { soundSettings, useSoundSettings } from '../engine/audio/audio';
import { SKY_TOOLS, skyTools, useSky } from '../engine/sky/sky';
import { WEATHER, type WeatherId } from '../engine/sky/skyCore';

interface SettingsBodyProps {
  settings: GraphicsSettings;
  onUpdateSettings: (newSettings: GraphicsSettings) => void;
}

const QUALITIES: { id: GraphicsQuality; label: string }[] = [
  { id: 'low', label: 'Low' },
  { id: 'medium', label: 'Medium' },
  { id: 'high', label: 'High' },
];

/** Test builds only (never in a release): jump to an hour or a kind of weather to look at it. */
const SkyTools: React.FC = () => {
  const s = useSky();
  return (
    <div data-testid="sky-tools">
      <div className="ds-section">Time and weather (test build)</div>
      <div className="ds-list">
        <div className="ds-row ds-row-static">
          <span className="ds-row-icon" aria-hidden>🕒</span>
          <label htmlFor="sky-hour" className="ds-row-title ds-row-shrink">Time</label>
          <input id="sky-hour" type="range" min={0} max={23.5} step={0.5} value={s.hour} onChange={(e) => skyTools.set(Number(e.target.value))} className="ds-range" aria-label="Time of day" />
          <span className="ds-row-value">{s.time}</span>
        </div>
      </div>
      <div className="ds-seg" role="radiogroup" aria-label="Weather" style={{ marginTop: 8, flexWrap: 'wrap' }}>
        {(Object.keys(WEATHER) as WeatherId[]).map((id) => (
          <button key={id} type="button" role="radio" aria-checked={s.weather === id} className={`ds-seg-opt${s.weather === id ? ' on' : ''}`} onClick={() => skyTools.set(undefined, id)}>{id === 'storm' ? 'Storm' : WEATHER[id].name}</button>
        ))}
      </div>
    </div>
  );
};

/**
 * The game's real settings (graphics preset, sound effects), laid out in the design system: a segmented control,
 * read-only rows that show what the preset actually sets, and a switch. Shared by the Settings panel and the
 * Settings tab of the player sheet. Nothing here is a placeholder: every control changes the game.
 */
export const SettingsBody: React.FC<SettingsBodyProps> = ({ settings, onUpdateSettings }) => {
  const sound = useSoundSettings();
  const volume = Math.round(sound.volume * 100);

  return (
    <div className="ds-settings">
      <div className="ds-section" id="settings-graphics">Graphics</div>
      <div className="ds-seg" role="radiogroup" aria-labelledby="settings-graphics">
        {QUALITIES.map((q) => (
          <button
            key={q.id}
            type="button"
            role="radio"
            aria-checked={settings.quality === q.id}
            className={`ds-seg-opt${settings.quality === q.id ? ' on' : ''}`}
            onClick={() => onUpdateSettings(GRAPHICS_PRESETS[q.id])}
          >
            {q.label}
          </button>
        ))}
      </div>
      <p className="ds-hint">Lower settings run smoother on phones.</p>
      <div className="ds-list">
        <div className="ds-row ds-row-static">
          <span className="ds-row-icon" aria-hidden>🖥️</span>
          <span className="ds-row-title">Resolution scale</span>
          <span className="ds-row-value">{Number(settings.dpr.toFixed(2))}x</span>
        </div>
        <div className="ds-row ds-row-static">
          <span className="ds-row-icon" aria-hidden>🌗</span>
          <span className="ds-row-title">Shadows</span>
          <span className="ds-row-value" style={{ color: settings.shadows ? 'var(--color-naija-green-bright)' : 'var(--color-naija-gold)' }}>
            {settings.shadows ? `On (${settings.shadowMapSize}px)` : 'Off'}
          </span>
        </div>
        <div className="ds-row ds-row-static">
          <span className="ds-row-icon" aria-hidden>✨</span>
          <span className="ds-row-title">Smooth edges</span>
          <span className="ds-row-value">{settings.antialias || lowEnd ? 'On' : 'Off'}</span>
        </div>
      </div>

      {SKY_TOOLS && <SkyTools />}

      <div className="ds-section">Sound</div>
      <div className="ds-list" data-testid="sound-settings">
        <div className="ds-row ds-row-static">
          <span className="ds-row-icon" aria-hidden>🔇</span>
          <span className="ds-row-title">
            Mute all sound
            <span className="ds-row-sub">Music, engines and horns</span>
          </span>
          <button
            type="button"
            role="switch"
            aria-checked={sound.muted}
            aria-label="Mute all sound"
            data-testid="sound-mute"
            className={`ds-switch${sound.muted ? ' on' : ''}`}
            onClick={() => soundSettings.set({ muted: !sound.muted })}
          />
        </div>
        <div className="ds-row ds-row-static">
          <span className="ds-row-icon" aria-hidden>🎵</span>
          <span className="ds-row-title">
            Title music
            <span className="ds-row-sub">The beat on the menu screens</span>
          </span>
          <button
            type="button"
            role="switch"
            aria-checked={sound.music}
            aria-label="Title music"
            data-testid="music-switch"
            className={`ds-switch${sound.music ? ' on' : ''}`}
            onClick={() => soundSettings.set({ music: !sound.music })}
          />
        </div>
        <div className="ds-row ds-row-static">
          <span className="ds-row-icon" aria-hidden>🔉</span>
          <label htmlFor="sound-volume" className="ds-row-title ds-row-shrink">Volume</label>
          <input
            id="sound-volume"
            type="range"
            min={0}
            max={100}
            step={5}
            value={volume}
            onChange={(e) => soundSettings.set({ volume: Number(e.target.value) / 100 })}
            className="ds-range"
            data-testid="sound-volume"
            aria-label="Sound volume"
          />
          <span className="ds-row-value">{volume} %</span>
        </div>
      </div>
    </div>
  );
};
