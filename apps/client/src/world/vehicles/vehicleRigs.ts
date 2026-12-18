/**
 * Vehicle rigging standard (VR01, 17 Dec 2026; pure, tests/geo/vehicle-rig.test.ts; docs/assets/vehicle-rigging-vr01.md).
 *
 * A rig records what was measured on one vehicle's model and what the model can and cannot do, so the existing systems
 * (fleetSpecs.ts → vehicleAdapter → vehicleOccupancy / vehicleDriving / FleetCar / SeatedFigure) use measured values in
 * place of the generic estimates `fleetSpec` makes for an unrigged car. It adds no driving system of its own.
 *
 * Model-local frame, as everywhere in the fleet: metres, nose +Z, left side +X, tyres on y = 0, centred on the wheels.
 *
 * A rig never changes a licence status. Release is decided only by assets/licences/vehicles.json and the release gate
 * (`npm run release:check-licences`): a `pilot` rig on an unresolved model is for development testing only.
 */
export type RigSeatId = 'driver' | 'front_passenger' | 'rear_left' | 'rear_right';
type V3 = [number, number, number];

/**
 * Where the occupants go, measured on the model (VR02). Replaces `fleetSpec`'s generic seat estimates (seat height
 * 0.45, floor at the wheel hubs, roof at the overall height) for the seats, their boarding points and exits.
 */
export interface RigOccupants {
  /** Footwell floor (y) the seated figure's feet rest on. */
  floor: number;
  /** Outside of the roof over the seats (y), ignoring roof racks, light bars and antennas: the head stays under it. */
  roof: number;
  /**
   * The seats: hip-point base, as `VehicleModelSpec.seats` (the figure's hips go 6 cm above and 15–20 cm ahead);
   * `floor` where that seat's feet rest higher than the footwell (a bus seat over a wheel arch).
   */
  seats: { id: RigSeatId; local: V3; floor?: number }[];
  /** Where people board along the body (z), when it is not beside the seat: a bus's front and middle doors. */
  doorZ?: { front: number; rear: number };
  /** Motorcycles: handlebar grips and footpegs (+X side first), measured on the model. */
  rider?: { grips: [V3, V3]; pegs: [V3, V3] };
}

export interface VehicleRig {
  id: string;
  /** `pilot`: rigged and tested in development, awaiting the owner's acceptance; `accepted`: approved by the owner. */
  status: 'pilot' | 'accepted';
  rigged: string;
  /** Configuration family (VR02): sets the rules the measured values follow (docs/assets/vehicle-rigging-vr02.md). */
  category: 'hatchback' | 'saloon' | 'suv' | 'sports' | 'police' | 'bus' | 'motorcycle';
  /**
   * Centre line of the cabin (model-local x) at seat height. The fleet frame is centred on the wheels; a generated
   * body can sit off that line, and the seats follow the body, not the wheel track.
   */
  cabinCentreX: number;
  /** The driver's side: left-hand drive puts the driver on +X (Nigeria drives on the right). */
  driveSide: 'left-hand';
  /**
   * Where the driver's hands go (rim centre, the rim's turning axis pointing forward and down as measured on the W201,
   * rim radius). `mesh: false` means the model
   * has no steering-wheel mesh: this is a pose target for the seated figure only, nothing is drawn or animated there.
   * `mesh: true` means a wheel is modelled there, inside the one body mesh (VR02: measured from cross-sections): the
   * hands hold it, but it is not a separate node, so it does not turn (VR03 uploads: when the near model has its own
   * `steering_wheel` node, the manifest's measured wheel is used and that node turns). Motorcycles: the bars' centre between the grips;
   * their fork (`steer_FL`) is a separate node and does turn, about the vertical.
   */
  steering: { centre: [number, number, number]; axis: [number, number, number]; radius: number; mesh: boolean };
  /** Doors: `separate` (own nodes, hinge pivots) or `fused` (part of one body shell: cannot open; aligned boarding). */
  doors: 'separate' | 'fused' | 'none';
  /**
   * Cabin: `modelled` (seats and dashboard inside the body), `partial` (floor and roof frame only, no seats),
   * `closed-shell` (windows painted on an empty body) or `open` (a motorcycle: the rider is outside).
   */
  cabin: 'modelled' | 'partial' | 'closed-shell' | 'open';
  /** A first-person seat camera is offered only for a modelled cabin (a closed shell has nothing to see inside). */
  firstPerson: boolean;
  /** Measured facts behind the values above (for the record and the test). */
  measured: {
    /** Null on a motorcycle (no roof). */
    roofAtDriver: number | null;
    /** Null when there is no rear seat (two-seaters, motorcycles). */
    roofAtRear: number | null;
    /** Top of the body at the windscreen base (cars); the headstock top (motorcycles). */
    beltlineAtCowl: number;
    cowlZ: number;
    bodySide: { plusX: number; minusX: number };
    /** VR01 count of triangles inside the City Hatch's cabin box (the VR02 rigs classify the cabin by `cabin`). */
    cabinTriangles?: number;
  };
  /** Measured occupant positions (VR02). Without it, `fleetSpec` keeps its generic estimates (the City Hatch). */
  occupants?: RigOccupants;
  /** What the model lacks, in the owner's words for a replacement or a remodel. */
  limits: string[];
}

/**
 * City Hatch (`city_car`), the VR01 pilot. Measured by ray casting `city_car_near.glb` (body node, world transform):
 * vertical rays along the driver's line (x = 0.36) and horizontal rays across the cabin at z = −0.3.
 */
const CITY_CAR: VehicleRig = {
  id: 'city_car',
  status: 'accepted', // the owner approved VR01 (18 Dec 2026)
  rigged: 'VR01, 17 Dec 2026',
  category: 'hatchback',
  cabinCentreX: -0.045,
  driveSide: 'left-hand',
  // behind the cowl (z ≈ 1.0) at the height of the beltline: a typical hatchback wheel position for this body
  steering: { centre: [0.315, 0.82, 0.33], axis: [0, -0.42, 0.91], radius: 0.18, mesh: false },
  doors: 'fused',
  cabin: 'closed-shell',
  firstPerson: false,
  measured: {
    roofAtDriver: 1.38,
    roofAtRear: 1.33,
    beltlineAtCowl: 0.93,
    cowlZ: 1.0,
    bodySide: { plusX: 0.82, minusX: -0.91 },
    cabinTriangles: 0,
  },
  limits: [
    'One closed body shell with one texture: no door, glass, seat, dashboard or steering-wheel meshes.',
    'Windows are painted on the texture, so people inside cannot be seen from outside and there is no first-person view.',
    'Doors cannot open: cutting them out would leave holes into an empty shell with no door edges or interior.',
    'The body sits 4–5 cm toward −X of the wheel track (a generation artefact): the +X tyres stand slightly proud.',
  ],
};

/*
 * VR02 (18 Dec 2026): the other fourteen city vehicles, each measured on its own near model with
 * tools/asset-pipeline/measure-vehicle-cabin.mjs (body sides, cabin centre, top profile, windscreen base, the surfaces a
 * vertical ray meets along each seat line) and, for the modelled cabins (bus, Security Interceptor, Kestrel RS, Sahel
 * Trekker) and the motorcycles, cross-sections through the seats, steering wheel, grips and pegs. Rules per category
 * (docs/assets/vehicle-rigging-vr02.md §3), applied to each car's own measurements:
 * - closed shells: floor 0.10 above the underside at the seat line; seat (hip-point base) above it by 0.34 (SUV),
 *   0.28 (saloon) or 0.20 (sports), never closer than 0.90 under the roof skin; steering-wheel target 0.60 (upright
 *   windscreen) or 0.70 (raked) behind the windscreen base, 0.36 above the seat; seats 0.62 behind it, rear seats 0.90
 *   further back; driver 0.50 inside the body side (0.34–0.44 from the centre line);
 * - modelled cabins: the seat cushions and the steering wheel where the cross-sections show them;
 * - motorcycles: the saddle, grips and pegs where the sections show them.
 */
const W201_COLUMN: V3 = [0, -0.42, 0.91]; // the W201's measured steering-column direction, used for unmeasured columns
const SHELL_LIMITS = [
  'One closed body shell: no door, glass, seat, dashboard or steering-wheel meshes; windows are painted on the texture.',
  'People inside cannot be seen from outside and there is no first-person view.',
  'Doors cannot open: they are part of the shell (aligned boarding transition, no door animation).',
];
/** Driver and front passenger either side of the cabin's centre line; the rear pair 0.36 either side of it. */
function carSeats(cx: number, off: number, y: number, z: number, rear?: { y: number; z: number }): RigOccupants['seats'] {
  const seats: RigOccupants['seats'] = [
    { id: 'driver', local: [cx + off, y, z] },
    { id: 'front_passenger', local: [cx - off, y, z] },
  ];
  if (rear) seats.push({ id: 'rear_left', local: [cx + 0.36, rear.y, rear.z] }, { id: 'rear_right', local: [cx - 0.36, rear.y, rear.z] });
  return seats;
}
const shell = (r: Omit<VehicleRig, 'status' | 'rigged' | 'driveSide' | 'doors' | 'cabin' | 'firstPerson' | 'limits'> & { limits?: string[] }): VehicleRig => ({
  status: 'accepted', rigged: 'VR02, 18 Dec 2026', driveSide: 'left-hand', doors: 'fused', cabin: 'closed-shell', firstPerson: false,
  ...r, limits: [...SHELL_LIMITS, ...(r.limits ?? [])],
});

const STAR_LIMO = shell({
  id: 'star_limo', category: 'suv', cabinCentreX: 0,
  steering: { centre: [0.44, 1.21, 0.6], axis: W201_COLUMN, radius: 0.19, mesh: false },
  measured: { roofAtDriver: 1.98, roofAtRear: 1.99, beltlineAtCowl: 1.328, cowlZ: 1.2, bodySide: { plusX: 0.968, minusX: -0.968 } },
  occupants: { floor: 0.51, roof: 1.98, seats: carSeats(0, 0.44, 0.85, -0.02, { y: 0.85, z: -0.92 }) },
});
const CAR_TWO = shell({
  id: 'car_two', category: 'suv', cabinCentreX: 0,
  steering: { centre: [0.44, 1.31, 0.62], axis: W201_COLUMN, radius: 0.19, mesh: false },
  measured: { roofAtDriver: 2.07, roofAtRear: 2.09, beltlineAtCowl: 1.401, cowlZ: 1.215, bodySide: { plusX: 0.982, minusX: -0.982 } },
  occupants: { floor: 0.61, roof: 2.07, seats: carSeats(0, 0.44, 0.95, 0, { y: 0.95, z: -0.9 }) },
});
const POLICE_ONE = shell({
  id: 'police_one', category: 'police', cabinCentreX: 0,
  steering: { centre: [0.37, 1.23, 0.55], axis: W201_COLUMN, radius: 0.19, mesh: false },
  measured: { roofAtDriver: 1.96, roofAtRear: 1.96, beltlineAtCowl: 1.351, cowlZ: 1.15, bodySide: { plusX: 0.867, minusX: -0.867 } },
  occupants: { floor: 0.53, roof: 1.96, seats: carSeats(0, 0.37, 0.87, -0.07, { y: 0.87, z: -0.97 }) },
  limits: [
    'The light bar and roof rack stand 0.1–0.2 m above the roof skin (1.96 m), which the seated heads stay under.',
  ],
});
const PATROL = shell({
  id: 'patrol', category: 'police', cabinCentreX: 0,
  steering: { centre: [0.43, 0.8, 0.38], axis: W201_COLUMN, radius: 0.18, mesh: false },
  measured: { roofAtDriver: 1.34, roofAtRear: 1.26, beltlineAtCowl: 0.973, cowlZ: 0.975, bodySide: { plusX: 0.936, minusX: -0.931 } },
  occupants: { floor: 0.24, roof: 1.34, seats: carSeats(0, 0.43, 0.44, -0.24, { y: 0.36, z: -1.04 }) },
  limits: ['A fastback roof: the rear seats sit lower (0.36) to keep the heads 0.9 m under the falling roofline.'],
});
const CAR_4K = shell({
  id: 'car_4k', category: 'suv', cabinCentreX: 0,
  steering: { centre: [0.44, 1.02, 0.38], axis: W201_COLUMN, radius: 0.18, mesh: false },
  measured: { roofAtDriver: 1.61, roofAtRear: 1.62, beltlineAtCowl: 1.101, cowlZ: 1.08, bodySide: { plusX: 0.97, minusX: -0.967 } },
  occupants: { floor: 0.32, roof: 1.61, seats: carSeats(0, 0.44, 0.66, -0.24, { y: 0.66, z: -1.14 }) },
});
const CAR_D = shell({
  id: 'car_d', category: 'suv', cabinCentreX: 0,
  steering: { centre: [0.44, 1.02, 0.38], axis: W201_COLUMN, radius: 0.18, mesh: false },
  measured: { roofAtDriver: 1.61, roofAtRear: 1.62, beltlineAtCowl: 1.1, cowlZ: 1.078, bodySide: { plusX: 0.969, minusX: -0.967 } },
  occupants: { floor: 0.32, roof: 1.61, seats: carSeats(0, 0.44, 0.66, -0.24, { y: 0.66, z: -1.14 }) },
  limits: ['The same body as the Onyx Touring (car_4k) within 3 mm: the measured values match it.'],
});
const SPORT_PORSCHE = shell({
  id: 'sport_porsche', category: 'sports', cabinCentreX: 0,
  steering: { centre: [0.38, 0.78, 0.19], axis: W201_COLUMN, radius: 0.17, mesh: false },
  measured: { roofAtDriver: 1.32, roofAtRear: null, beltlineAtCowl: 0.878, cowlZ: 0.885, bodySide: { plusX: 0.883, minusX: -0.882 } },
  occupants: { floor: 0.22, roof: 1.32, seats: carSeats(0, 0.38, 0.42, -0.43) },
});
const SPORT_GT = shell({
  id: 'sport_gt', category: 'sports', cabinCentreX: 0,
  steering: { centre: [0.39, 0.58, 0.42], axis: W201_COLUMN, radius: 0.17, mesh: false },
  measured: { roofAtDriver: 1.12, roofAtRear: null, beltlineAtCowl: 0.735, cowlZ: 1.024, bodySide: { plusX: 0.892, minusX: -0.893 } },
  occupants: { floor: 0.13, roof: 1.12, seats: carSeats(0, 0.39, 0.22, -0.2) },
  limits: ['Only 1.13 m tall: the seat is 0.22 m off the ground (0.09 m over the floor), so the seated figure sits with its legs nearly flat.'],
});

/** Security Interceptor: the only police car with a modelled cabin (front buckets, rear bench, dashboard). */
const POLICE_TWO: VehicleRig = {
  id: 'police_two', status: 'accepted', rigged: 'VR02, 18 Dec 2026', category: 'police', cabinCentreX: 0, driveSide: 'left-hand',
  // the hands go to the structure in front of the driver (x 0.33–0.55, y 0.9–1.2, z 0.6–1.0 in the sections); it could
  // not be confirmed to be a wheel rim (rays across it find a 0.16–0.22 m wide part), so it is a pose target only
  steering: { centre: [0.43, 1.04, 0.78], axis: W201_COLUMN, radius: 0.18, mesh: false },
  doors: 'fused', cabin: 'modelled', firstPerson: false,
  measured: { roofAtDriver: 1.69, roofAtRear: 1.74, beltlineAtCowl: 1.153, cowlZ: 1.265, bodySide: { plusX: 0.908, minusX: -0.909 } },
  occupants: {
    floor: 0.46, roof: 1.69, // the roof skin is lowest over the driver (the sloping windscreen header)
    // front cushions (top 0.76, z 0.13–0.55, centred at x ±0.42); the rear bench (top 0.79, z −0.95 to −0.5)
    seats: [
      { id: 'driver', local: [0.43, 0.74, 0] }, { id: 'front_passenger', local: [-0.43, 0.74, 0] },
      { id: 'rear_left', local: [0.4, 0.78, -0.95] }, { id: 'rear_right', local: [-0.4, 0.78, -0.95] },
    ],
  },
  limits: [
    'Seats and dashboard are modelled inside the single body mesh; a part in front of the driver could not be confirmed to be a steering wheel, and nothing there turns.',
    'The windows are opaque (mesh grilles painted on): occupants cannot be seen from outside; no first-person view.',
    'Doors are part of the body: aligned boarding transition, no door animation.',
  ],
};
/** Kestrel RS: a two-seater with modelled bucket seats, dashboard and steering wheel. */
const PUCH: VehicleRig = {
  id: 'puch', status: 'accepted', rigged: 'VR02, 18 Dec 2026', category: 'sports', cabinCentreX: 0, driveSide: 'left-hand',
  // the wheel ring in the sections at x = 0.4 and z = 0.25
  steering: { centre: [0.33, 0.77, 0.25], axis: W201_COLUMN, radius: 0.17, mesh: true },
  doors: 'fused', cabin: 'modelled', firstPerson: false,
  measured: { roofAtDriver: 1.31, roofAtRear: null, beltlineAtCowl: 0.878, cowlZ: 0.889, bodySide: { plusX: 0.872, minusX: -0.872 } },
  // bucket cushions (top 0.36–0.40, z −0.45 to 0, centred at x ±0.36), backrests from z −0.45; floor 0.23
  occupants: { floor: 0.23, roof: 1.31, seats: [{ id: 'driver', local: [0.34, 0.37, -0.45] }, { id: 'front_passenger', local: [-0.34, 0.37, -0.45] }] },
  limits: [
    'Seats, dashboard and steering wheel are modelled inside the single body mesh: the wheel cannot turn.',
    'The windows are part of the one opaque material: occupants cannot be seen from outside; no first-person view.',
    'Doors are part of the body: aligned boarding transition, no door animation.',
  ],
};
/** Sahel Trekker: floor and roof frame modelled, no seats or dashboard. */
const CITY_JEEP: VehicleRig = {
  id: 'city_jeep', status: 'accepted', rigged: 'VR02, 18 Dec 2026', category: 'suv', cabinCentreX: 0, driveSide: 'left-hand',
  steering: { centre: [0.36, 1.42, 0.17], axis: W201_COLUMN, radius: 0.19, mesh: false },
  doors: 'fused', cabin: 'partial', firstPerson: false,
  measured: { roofAtDriver: 2.05, roofAtRear: 2.05, beltlineAtCowl: 1.433, cowlZ: 0.766, bodySide: { plusX: 0.855, minusX: -0.853 } },
  // floor 0.72 (a 0.84 tub behind z −0.73), roof skin 2.05 with a frame at 1.96 and the rack above
  occupants: { floor: 0.72, roof: 2.05, seats: carSeats(0, 0.36, 1.06, -0.45, { y: 1.06, z: -1.32 }) },
  limits: [
    'A floor (0.72 m) and roof frame are modelled, but no seats, dashboard or steering wheel: occupants sit on nothing visible.',
    'The windows are painted dark: occupants cannot be seen from outside; no first-person view.',
    'The roof rack, fuel cans and spare wheel raise the overall height to 2.50 m; the roof skin is at 2.05 m.',
    'Doors are part of the body: aligned boarding transition, no door animation.',
  ],
};
/** Abuja City Bus: a low-floor bus with a modelled driver's cab, seat rows on podiums and open window apertures. */
const BUS_CITY: VehicleRig = {
  id: 'bus_city', status: 'accepted', rigged: 'VR02, 18 Dec 2026', category: 'bus', cabinCentreX: -0.062, driveSide: 'left-hand',
  // the near-horizontal bus wheel in the sections at x = 0.55 and z = 4.42 (ring x 0.33–0.77, tilted about 45°)
  steering: { centre: [0.55, 1.3, 4.42], axis: [0, -0.7, 0.71], radius: 0.22, mesh: true },
  doors: 'fused', cabin: 'modelled', firstPerson: false,
  // windscreen base and dashboard top from the section at x = 0.55 (the profile's first steep rise is a roof step)
  measured: { roofAtDriver: 2.58, roofAtRear: 2.75, beltlineAtCowl: 1.5, cowlZ: 5.05, bodySide: { plusX: 0.992, minusX: -1.119 } },
  occupants: {
    floor: 0.58, roof: 2.55,
    seats: [
      // the driver's seat in the lowered cab (cushion top 0.92, x 0.35–0.83, backrest base z 3.85)
      { id: 'driver', local: [0.59, 0.92, 3.8] },
      // seat rows either side of the aisle: cushions 1.23–1.27 running forward from backrests at z 1.62 and −1.60
      // (scans along x = 0.70 and −0.78); the front pair stands over the front wheel arch, whose top (0.86) the feet rest on
      { id: 'front_passenger', local: [-0.78, 1.24, 1.65], floor: 0.86 },
      { id: 'rear_left', local: [0.7, 1.24, -1.55] }, { id: 'rear_right', local: [-0.78, 1.24, -1.55] },
    ],
    // passengers board at the front door (z ≈ 4.1) and the middle door (z ≈ 0.8)
    doorZ: { front: 4.1, rear: 0.8 },
  },
  limits: [
    'Driver\'s cab, seat rows, poles and the steering wheel are modelled inside the single body mesh: the wheel cannot turn.',
    'The window apertures are open: occupants are visible from outside.',
    'Door leaves are part of the body: they cannot fold open; aligned boarding transition at the door openings.',
    'Four seats are rigged (driver and three passengers) out of the model\'s rows; the game carries up to 24.',
  ],
};
const bike = (id: string, m: { seat: V3; grips: [V3, V3]; pegs: [V3, V3]; beltlineAtCowl: number; cowlZ: number; bodySide: { plusX: number; minusX: number } }): VehicleRig => ({
  id, status: 'accepted', rigged: 'VR02, 18 Dec 2026', category: 'motorcycle', cabinCentreX: 0, driveSide: 'left-hand',
  steering: { centre: [0, m.grips[0][1], m.grips[0][2]], axis: [0, 1, 0], radius: m.grips[0][0], mesh: true },
  doors: 'none', cabin: 'open', firstPerson: false,
  measured: { roofAtDriver: null, roofAtRear: null, beltlineAtCowl: m.beltlineAtCowl, cowlZ: m.cowlZ, bodySide: m.bodySide },
  occupants: { floor: m.pegs[0][1], roof: 2.2, seats: [{ id: 'driver', local: m.seat }], rider: { grips: m.grips, pegs: m.pegs } },
  limits: [
    'The handlebar is part of the steer_FL fork node: it turns with the front wheel, but the rider\'s hands keep their pose.',
    'Rider only: no pillion seat is rigged.',
  ],
});
// saddle dip (top 0.87, z −0.59 to −0.20), grips at the bar ends (y 1.15, z 0.57), pegs (x ±0.19, y 0.33, z 0.05)
const BIKE_CITY = bike('bike_city', {
  seat: [0, 0.88, -0.45], grips: [[0.33, 1.15, 0.57], [-0.33, 1.15, 0.57]], pegs: [[0.19, 0.33, 0.05], [-0.19, 0.33, 0.05]],
  beltlineAtCowl: 1.007, cowlZ: 0.779, bodySide: { plusX: 0.112, minusX: -0.178 },
});
// saddle (top 0.84, z −0.45 to −0.10), clip-on grips (y 1.00, z 0.64), rear-set pegs (x ±0.18, y 0.33, z −0.27)
const BIKE_SPORT = bike('bike_sport', {
  seat: [0, 0.84, -0.45], grips: [[0.32, 1.0, 0.64], [-0.32, 1.0, 0.64]], pegs: [[0.18, 0.33, -0.27], [-0.18, 0.33, -0.27]],
  beltlineAtCowl: 0.981, cowlZ: 0.699, bodySide: { plusX: 0.17, minusX: -0.225 },
});

/*
 * VR03 (18 Dec 2026): the owner's five uploads of 18 Dec (uploadedFleet.json). Each is measured on its own near model:
 * measure-vehicle-cabin.mjs --uploaded (body sides, cabin centre, windscreen base), side and cross sections through the
 * seats and steering wheel, and vertical rays at each seat's hip point (cushion, roof skin) and under the driver's feet.
 * All five have modelled cabins: the seat (hip-point base) sits on the measured cushion, its z 0.2 m (driver) or
 * 0.15 m (rear) behind where the hips go, just ahead of the backrest; the driver sits in line with the steering wheel.
 * Rights are unverified for all five (no source, creator or licence given): development only, release blocked.
 */
const UPLOAD_LIMITS = [
  'Doors are part of the body: aligned boarding transition, no door animation.',
  'No source page, creator or licence was given: rights unverified, and the release gate blocks the model.',
];
const upload = (r: Omit<VehicleRig, 'status' | 'rigged' | 'driveSide' | 'doors' | 'cabin' | 'firstPerson'>): VehicleRig => ({
  status: 'pilot', rigged: 'VR03, 18 Dec 2026', driveSide: 'left-hand', doors: 'fused', cabin: 'modelled', firstPerson: false,
  ...r, limits: [...r.limits, ...UPLOAD_LIMITS],
});
/** 2021 Mercedes-Benz EQS 580: a low-detail cabin (cushions, backrests, dashboard and wheel, about 1,600 triangles). */
const EQS_580 = upload({
  id: 'eqs_580_2021', category: 'saloon', cabinCentreX: 0,
  // the rim in cross-cuts at z 0.46 and 0.54 (x 0.22–0.58, y 0.85–1.18); the column direction was not measured
  steering: { centre: [0.4, 0.98, 0.5], axis: W201_COLUMN, radius: 0.18, mesh: true },
  measured: { roofAtDriver: 1.47, roofAtRear: 1.49, beltlineAtCowl: 0.981, cowlZ: 1.358, bodySide: { plusX: 0.954, minusX: -0.954 } },
  // front cushions 0.53 (backrest base z −0.04), rear bench 0.58 (backrest base z −1.0), floor 0.35
  occupants: { floor: 0.35, roof: 1.47, seats: carSeats(0, 0.4, 0.53, -0.1, { y: 0.58, z: -1.0 }) },
  limits: [
    'The steering wheel is part of the body mesh: it cannot turn.',
    'Some window glass is opaque black in the source: occupants are only partly visible from outside.',
  ],
});
/** Honda Civic Type R (FK8): sports buckets, rear bench and a separate steering-wheel node. */
const CIVIC_TYPE_R = upload({
  id: 'civic_type_r', category: 'hatchback', cabinCentreX: 0,
  steering: { centre: [0.371, 0.902, 0.425], axis: [0.001, -0.569, 0.822], radius: 0.188, mesh: true },
  measured: { roofAtDriver: 1.426, roofAtRear: 1.438, beltlineAtCowl: 0.951, cowlZ: 1.179, bodySide: { plusX: 0.909, minusX: -0.909 } },
  // buckets at the hips: the driver's cushion 0.43, the passenger's 0.50 (raised in the model; backrest bases z −0.04);
  // rear bench 0.50 (backrest base z −0.9); floor 0.30
  occupants: {
    floor: 0.3, roof: 1.426,
    seats: [
      { id: 'driver', local: [0.371, 0.43, -0.13] }, { id: 'front_passenger', local: [-0.371, 0.5, -0.13] },
      { id: 'rear_left', local: [0.36, 0.5, -1.0] }, { id: 'rear_right', local: [-0.36, 0.5, -1.0] },
    ],
  },
  limits: ['The steering wheel is its own node (steering_wheel) and turns; it sits close to the seat, so the arms are bent.'],
});
/** Rolls-Royce Cullinan: a modelled cabin and a separate steering-wheel node. */
const CULLINAN = upload({
  id: 'cullinan', category: 'suv', cabinCentreX: 0,
  steering: { centre: [0.418, 1.213, 0.467], axis: [0.002, -0.422, 0.907], radius: 0.202, mesh: true },
  measured: { roofAtDriver: 1.794, roofAtRear: 1.807, beltlineAtCowl: 1.255, cowlZ: 1.121, bodySide: { plusX: 0.99, minusX: -0.989 } },
  // front cushions 0.79 (backrest base z −0.1), rear seats 0.81 (backrest base z −1.12), floor 0.53
  occupants: { floor: 0.53, roof: 1.794, seats: carSeats(0, 0.418, 0.79, -0.16, { y: 0.81, z: -1.13 }) },
  limits: ['The steering wheel is its own node (steering_wheel) and turns.', 'The source has no textures: plain material colours only.'],
});
/** 2016 Rolls-Royce Dawn: a four-seat convertible, roof down (no roof over the seats), separate steering-wheel node. */
const DAWN = upload({
  id: 'dawn_2016', category: 'sports', cabinCentreX: 0,
  steering: { centre: [0.39, 0.997, 0.438], axis: [0.039, -0.436, 0.899], radius: 0.196, mesh: true },
  measured: { roofAtDriver: null, roofAtRear: null, beltlineAtCowl: 1.051, cowlZ: 1.042, bodySide: { plusX: 0.966, minusX: -0.967 } },
  // front cushions at the hips: the driver's 0.46, the passenger's 0.52 (raised in the model; backrest bases z 0.04);
  // rear cushions 0.56 (backrest base z −0.76), footwell 0.38; roof down: a nominal 2.2 as for a motorcycle, so nothing
  // lowers the heads
  occupants: {
    floor: 0.38, roof: 2.2,
    seats: [
      { id: 'driver', local: [0.39, 0.46, -0.12] }, { id: 'front_passenger', local: [-0.39, 0.52, -0.12] },
      { id: 'rear_left', local: [0.36, 0.56, -0.77] }, { id: 'rear_right', local: [-0.36, 0.56, -0.77] },
    ],
  },
  limits: [
    'Roof down: the source\'s folding-roof animation is not used (the hood stays stowed), so occupants are open to the sky.',
    'The steering wheel is its own node (steering_wheel) and turns; the front seats sit close to it, so the arms are bent.',
    'The rear seats are tight (backrest base z −0.76): the rear passengers\' knees sit near the front backrests.',
    'Two doors: as in the other two-door cars, the rear seats have no boarding point of their own (no folding front seat).',
  ],
});
/** Tesla Cybertruck: a low-poly modelled cabin (seats, dashboard, a yoke inside the body mesh). */
const CYBERTRUCK = upload({
  id: 'cybertruck', category: 'suv', cabinCentreX: 0,
  // the yoke in rays across the cabin at z 0.88–0.90 (grips at x 0.30–0.33 and 0.61–0.65, y 1.16–1.28); the column
  // direction was not measured
  steering: { centre: [0.47, 1.22, 0.89], axis: W201_COLUMN, radius: 0.16, mesh: true },
  // no windscreen base: the bonnet and windscreen are one straight slope; taken where the dashboard meets it
  measured: { roofAtDriver: 1.781, roofAtRear: 1.747, beltlineAtCowl: 1.45, cowlZ: 1.64, bodySide: { plusX: 0.935, minusX: -0.935 } },
  // front cushions 0.89 (backrest base z 0.42), rear bench 0.81 (backrest base z −0.5), floor 0.57
  occupants: { floor: 0.57, roof: 1.781, seats: carSeats(0, 0.47, 0.89, 0.33, { y: 0.81, z: -0.55 }) },
  limits: ['The yoke is part of the body mesh: it cannot turn.', 'A low-poly model (7,700 triangles) with a simple interior.'],
});

const RIGS: Record<string, VehicleRig> = Object.fromEntries([
  CITY_CAR, BUS_CITY, STAR_LIMO, SPORT_PORSCHE, CAR_TWO, POLICE_ONE, PATROL, POLICE_TWO, BIKE_CITY, BIKE_SPORT, CITY_JEEP, PUCH, SPORT_GT, CAR_4K, CAR_D,
  EQS_580, CIVIC_TYPE_R, CULLINAN, DAWN, CYBERTRUCK,
].map((r) => [r.id, r]));

/** The rig of a vehicle type, or null when it has not been rigged (generic estimates apply). */
export const vehicleRigOf = (id: string): VehicleRig | null => RIGS[id] ?? null;
/** Every rigged vehicle type. */
export const riggedVehicles = (): VehicleRig[] => Object.values(RIGS);
