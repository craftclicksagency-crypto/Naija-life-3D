import { HOME_FRONT_X, plotToWorld } from './communityPlan.ts';
import type { NpcAssetId, NpcSpec, NpcStop, NpcWaypoint } from '../../gameplay/streetNpcsCore';

/**
 * The neighbours a new player meets in New Dawn Community. Fictional people in looks the game already has. Each keeps to
 * one side of the main street (the shops' side, or the lanes between the rooms), so none has to cross it.
 * Plot metres; `face` is a yaw: 0 looks south (+z), π/2 east (+x).
 */
type Stop = { id: string; label: string; at: [number, number]; face: number; activity: NpcStop['activity']; pauseSec: number; /** On the way to the next stop. */ via?: [number, number][] };

function resident(base: Omit<NpcSpec, 'district' | 'stops' | 'legPaths'>, stops: Stop[]): NpcSpec {
  const wp = ([px, pz]: [number, number]): NpcWaypoint => { const [x, z] = plotToWorld(px, pz); return { x, z }; };
  return {
    ...base,
    district: 'wuse-2',
    stops: stops.map(({ id, label, at, face, activity, pauseSec }) => ({ id, label, ...wp(at), faceYaw: face, activity, pauseSec })),
    legPaths: stops.map((s, i) => [...(s.via ?? []), stops[(i + 1) % stops.length].at].map(wp)),
  };
}
const EAST = Math.PI / 2, WEST = -Math.PI / 2, NORTH = Math.PI;
/** The line people walk in front of the shops and the home: clear of the open doors and of the street. */
const FRONT = HOME_FRONT_X - 2.3;

export function buildCommunityResidents(): NpcSpec[] {
  return [
    resident({ id: 'npc_newdawn_blessing', name: 'Blessing', assetId: 'woman_ankara', gender: 'female', clothColor: null, walkSpeed: 1.82, startDelaySec: 1,
      greetingLine: 'Blessing: Welcome to New Dawn! The water point is just past your house.' }, [
      { id: 'blessing_water', label: 'Water point', at: [FRONT, 76], face: EAST, activity: 'stroll_pause', pauseSec: 6 },
      { id: 'blessing_shop', label: "Mama Chidi's Provisions", at: [FRONT, 41], face: EAST, activity: 'browse_shop', pauseSec: 5 },
    ]),
    resident({ id: 'npc_newdawn_emeka', name: 'Emeka', assetId: 'street_guy', gender: 'male', walkSpeed: 1.85, startDelaySec: 2,
      greetingLine: 'Emeka: You just land? Mama Chidi dey find parcel runner. Check the Jobs app for your phone.' }, [
      { id: 'emeka_stop', label: 'Bus stop', at: [FRONT, 24.5], face: WEST, activity: 'wait_ride', pauseSec: 7 },
      { id: 'emeka_front', label: 'Shop front', at: [FRONT, 33], face: WEST, activity: 'stroll_pause', pauseSec: 4 },
    ]),
    resident({ id: 'npc_newdawn_halima', name: 'Halima', assetId: 'woman_muslim', gender: 'female', clothColor: null, walkSpeed: 1.85, startDelaySec: 0.5,
      greetingLine: 'Halima: Good day! Everybody knows everybody here.' }, [
      { id: 'halima_lane', label: 'Middle lane', at: [103, 63], face: EAST, activity: 'stroll_pause', pauseSec: 5 },
      { id: 'halima_join', label: 'Lane corner', at: [56, 63], face: NORTH, activity: 'stroll_pause', pauseSec: 4 },
    ]),
    resident({ id: 'npc_newdawn_tari', name: 'Tari', assetId: 'young_hustler', gender: 'male', walkSpeed: 1.95, startDelaySec: 1.5,
      greetingLine: 'Tari: The parcel desk is down the road. Bring it there and they pay you sharp sharp.' }, [
      { id: 'tari_desk', label: 'Parcel desk', at: [FRONT, 119], face: EAST, activity: 'stroll_pause', pauseSec: 6 },
      { id: 'tari_road', label: 'Main street', at: [FRONT, 92], face: WEST, activity: 'stroll_pause', pauseSec: 4 },
    ]),
  ];
}

/**
 * Neighbours who have moved in next to the player's room (gameplay/housing.ts): each walks between their own door
 * and the lane in front of it.
 */
export function neighbourResidents(list: { id: string; room: number }[], defs: { id: string; name: string; assetId: string; gender: 'male' | 'female'; line: string }[],
  rooms: { door: { x: number; z: number }; faceNorth: boolean }[]): NpcSpec[] {
  return list.flatMap((n, k) => {
    const d = defs.find((x) => x.id === n.id), room = rooms[n.room];
    if (!d || !room) return [];
    const out = room.faceNorth ? -1 : 1, at = (dz: number): NpcWaypoint => ({ x: room.door.x, z: room.door.z + out * dz });
    return [{
      id: `npc_${d.id}`, name: d.name, assetId: d.assetId as NpcAssetId, gender: d.gender, walkSpeed: 1.7 + (k % 3) * 0.08, startDelaySec: k * 0.4,
      greetingLine: d.line, district: 'wuse-2' as const,
      stops: [
        { id: `${d.id}_door`, label: 'Front door', ...at(0), faceYaw: room.faceNorth ? NORTH : 0, activity: 'stroll_pause' as const, pauseSec: 6 },
        { id: `${d.id}_lane`, label: 'Lane', ...at(1.6), faceYaw: room.faceNorth ? 0 : NORTH, activity: 'stroll_pause' as const, pauseSec: 5 },
      ],
      legPaths: [[at(1.6)], [at(0)]],
    }];
  });
}
