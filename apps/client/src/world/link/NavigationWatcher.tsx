import React, { useEffect } from 'react';
import { ARRIVE_M, waypoint } from '../waypoint';
import { navigation, offRoute } from '../navigation';
import { playerEvents } from '../../engine/playerEvents';
import { abujaNet, playerAbuja, useAbujaNetwork } from './networkStore';

/**
 * Route guidance in either area (Abuja frame): clears the marker and route on arrival (with a
 * notice), and plans the route again from the player's position when they stray more than 25 m —
 * so routes update as the player moves, including across the Estate Link.
 */
export const NavigationWatcher: React.FC = () => {
  const net = useAbujaNetwork();
  useEffect(() => {
    void abujaNet.load().catch(() => undefined);
    const t = setInterval(() => {
      const p = playerAbuja();
      if (!p) return;
      const w = waypoint.get();
      if (w && Math.hypot(w.x - p[0], w.z - p[1]) < ARRIVE_M) {
        waypoint.set(null);
        navigation.set(null);
        playerEvents.emit({ type: 'notice', text: `You have arrived: ${w.label}.` });
        return;
      }
      const g = navigation.get();
      if (g && net && offRoute(g.points, p[0], p[1]) > 25) {
        const r = net.route(p[0], p[1], g.target.x, g.target.z, g.mode);
        if (r) navigation.set({ ...g, points: [...r.points, [g.target.x, g.target.z]], length: r.length });
      }
    }, 400);
    return () => clearInterval(t);
  }, [net]);
  return null;
};
