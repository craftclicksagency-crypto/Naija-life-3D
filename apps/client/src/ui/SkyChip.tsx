import React from 'react';
import { useSky } from '../engine/sky/sky';
import type { WeatherId } from '../engine/sky/skyCore';

const ICON: Record<WeatherId, string> = { clear: '☀️', cloudy: '⛅', rain: '🌧️', storm: '⛈️', harmattan: '🌫️' };
export const skyIcon = (weather: WeatherId, hour: number) => (weather === 'clear' && (hour < 6.5 || hour >= 18.5) ? '🌙' : ICON[weather]);

/** The game's clock and weather in the status pill. Only this redraws when they change. */
export const SkyChip: React.FC = () => {
  const s = useSky();
  return <span className="hud-sky" data-testid="hud-sky" title={`${s.time}, ${s.name}`}>{skyIcon(s.weather, s.hour)} {s.time}</span>;
};
