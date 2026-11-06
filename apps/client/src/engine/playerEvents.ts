/**
 * Lightweight event channel from the player controller to the HUD
 * (recovery notices, stuck hints). Avoids pushing per-frame state through React.
 */
export type PlayerEvent =
  | { type: 'recovered'; reason: 'fell' | 'out-of-bounds' | 'invalid' }
  | { type: 'stuck' }
  | { type: 'unstuck' }
  /** Navigation and map notices (marker reached, edge of the mapped area). */
  | { type: 'notice'; text: string };

type Listener = (e: PlayerEvent) => void;
const listeners = new Set<Listener>();

export const playerEvents = {
  emit(e: PlayerEvent) {
    listeners.forEach((l) => l(e));
  },
  subscribe(l: Listener) {
    listeners.add(l);
    return () => {
      listeners.delete(l);
    };
  },
};
