/**
 * Interstate travel registry: Nigeria's 36 states and the Federal Capital Territory.
 *
 * Only state names are recorded (public, VERIFIED administrative divisions). No capitals, cities,
 * fares, routes or journey times are claimed. Abuja (FCT) is the only state with playable content;
 * every other state is 'coming-soon' until it is built and approved. Activating a state is a
 * deliberate change here (status 'available' plus a world entry), never automatic.
 */
export type StateStatus = 'current' | 'available' | 'coming-soon';

export interface NigerianState {
  id: string;
  name: string;
  /** ISO 3166-2 code (as on the OpenStreetMap boundary; national map key). */
  iso: string;
  status: StateStatus;
  /** District registry id that a traveller arrives in, or null while the state has no content. */
  arrival: string | null;
  note: string;
}

const soon = (id: string, name: string, iso: string): NigerianState => ({ id, name, iso, status: 'coming-soon', arrival: null, note: 'Coming soon.' });

export const NIGERIAN_STATES: readonly NigerianState[] = [
  { id: 'fct', name: 'Federal Capital Territory (Abuja)', iso: 'NG-FC', status: 'current', arrival: null, note: 'You are here. Move around Abuja with the Locations app.' },
  soon('abia', 'Abia', 'NG-AB'),
  soon('adamawa', 'Adamawa', 'NG-AD'),
  soon('akwa-ibom', 'Akwa Ibom', 'NG-AK'),
  soon('anambra', 'Anambra', 'NG-AN'),
  soon('bauchi', 'Bauchi', 'NG-BA'),
  soon('bayelsa', 'Bayelsa', 'NG-BY'),
  soon('benue', 'Benue', 'NG-BE'),
  soon('borno', 'Borno', 'NG-BO'),
  soon('cross-river', 'Cross River', 'NG-CR'),
  soon('delta', 'Delta', 'NG-DE'),
  soon('ebonyi', 'Ebonyi', 'NG-EB'),
  soon('edo', 'Edo', 'NG-ED'),
  soon('ekiti', 'Ekiti', 'NG-EK'),
  soon('enugu', 'Enugu', 'NG-EN'),
  soon('gombe', 'Gombe', 'NG-GO'),
  soon('imo', 'Imo', 'NG-IM'),
  soon('jigawa', 'Jigawa', 'NG-JI'),
  soon('kaduna', 'Kaduna', 'NG-KD'),
  soon('kano', 'Kano', 'NG-KN'),
  soon('katsina', 'Katsina', 'NG-KT'),
  soon('kebbi', 'Kebbi', 'NG-KE'),
  soon('kogi', 'Kogi', 'NG-KO'),
  soon('kwara', 'Kwara', 'NG-KW'),
  soon('lagos', 'Lagos', 'NG-LA'),
  soon('nasarawa', 'Nasarawa', 'NG-NA'),
  soon('niger', 'Niger', 'NG-NI'),
  soon('ogun', 'Ogun', 'NG-OG'),
  soon('ondo', 'Ondo', 'NG-ON'),
  soon('osun', 'Osun', 'NG-OS'),
  soon('oyo', 'Oyo', 'NG-OY'),
  soon('plateau', 'Plateau', 'NG-PL'),
  soon('rivers', 'Rivers', 'NG-RI'),
  soon('sokoto', 'Sokoto', 'NG-SO'),
  soon('taraba', 'Taraba', 'NG-TA'),
  soon('yobe', 'Yobe', 'NG-YO'),
  soon('zamfara', 'Zamfara', 'NG-ZA'),
];

/** States a traveller can go to now (none until a state is approved and built). */
export const travelDestinations = (): NigerianState[] => NIGERIAN_STATES.filter((s) => s.status === 'available' && !!s.arrival);

export function validateStates(states: readonly NigerianState[] = NIGERIAN_STATES): string[] {
  const e: string[] = [];
  const ids = new Set<string>();
  for (const s of states) {
    if (ids.has(s.id)) e.push(`${s.id}: duplicate`);
    ids.add(s.id);
    if (s.status === 'available' && !s.arrival) e.push(`${s.id}: available without an arrival district`);
    if (s.status === 'coming-soon' && s.arrival) e.push(`${s.id}: coming soon but claims an arrival district`);
  }
  if (states.filter((s) => s.status === 'current').length !== 1) e.push('exactly one current state required');
  return e;
}
