/**
 * The one list of vehicles whose model files are not in this repository (integration/dec18, 18 Dec 2026).
 *
 * Their source page, creator and licence are unknown, so the files may not be distributed (docs/integration-dec18.md).
 * The fleet (fleet.ts) leaves them out, and everything else asks the fleet: the dealership, the Help screen's credits,
 * the vehicle preview, traffic and the loaders never offer them or ask for a missing file. The convoy (motorcade.ts)
 * reads this list directly. A saved game that owns one keeps it: the car shows as unavailable in My Cars.
 *
 * This list clears nothing for release: tools/release/check-licences.mjs still checks every vehicle, these included.
 * To bring one back, record its licence (assets/licences/vehicles.json), add its files and remove it here.
 */
export const WITHHELD_VEHICLES: readonly string[] = [
  // uploads of 16 Dec 2026
  'escalade_2021', 'land_cruiser_2022', 'bmw_7_e38', 'suburban', 'maybach_vision6', 'cyber_car', 'defender_130',
  // uploads of 18 Dec 2026
  'eqs_580_2021', 'civic_type_r', 'cullinan', 'dawn_2016', 'cybertruck',
];

export const isWithheld = (id: string): boolean => WITHHELD_VEHICLES.includes(id);
