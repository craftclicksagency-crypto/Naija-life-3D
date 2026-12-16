/**
 * The owner's uploaded cars of 16 Dec 2026, for sale at the Car Dealer (owner decision, 16 Dec 2026: all seven go
 * into the dealership collection; the 2021 Cadillac Escalade also carries the President in the convoy).
 *
 * Sources: assets/source/vehicles/ (kept out of git and out of public/; moved there from the repository root, where
 * they were uploaded). build-fleet.mjs --uploaded checks each one against the SHA-256 below and only reads it.
 * Output: apps/client/public/models/vehicles/collection/<id>_near|_mid|_far.glb and
 * apps/client/src/world/vehicles/uploadedFleet.json.
 *
 * Licence: the owner says the models came from a free download site; the pages were not given, so no creator,
 * source page or licence is recorded. The files carry no author or licence metadata (they were re-exported with
 * glTF-Transform). The release gate (tools/release/check-licences.mjs) blocks all seven until each is recorded and
 * verified in assets/licences/vehicles.json. Car makers' names and badges are trademarks (a separate legal review).
 *
 * `front`: the source-space direction of the nose. `length`: the length the car is scaled to, in metres: the real
 * car's for production models; the source's own where it is already modelled in metres (Maybach concept, Defender);
 * a game choice for the fictional Cyber Car. `mirrorX`: the source holds only the left half of the body (a mirror
 * modifier that was not applied before export); the half is mirrored across x = 0 to make the whole car.
 * `steeringAt`: the steering wheel is fused to the dashboard, so build-fleet records this hand-measured ring (centre,
 * axis toward the dashboard, radius; normalised frame, metres) instead of searching for one. Measured on 16 Dec 2026
 * from top and side slices of the normalised cabin; all three are on the left (+x). In the Escalade the search
 * otherwise picks a rear-seat screen on the passenger side.
 */
const SUPPLIED = 'Owner upload, 16 Dec 2026 (free download site; page not recorded)';

export const UPLOADED = [
  { id: 'escalade_2021', name: '2021 Cadillac Escalade', src: '2021 cadillac escalade.glb', sha256: 'cc6c60d2ceb9cef35d011c9cf28c282e3dab973a8efdee5740c872130b6d8c4a', front: '+z', length: 5.38, steeringAt: { centre: [0.41, 1.33, 0.63], axis: [0, -0.364, 0.931], radius: 0.18 }, nearTris: 40000, farTris: 4000 },
  { id: 'land_cruiser_2022', name: '2022 Toyota Land Cruiser', src: '2022 Toyota Land cruiser.glb', sha256: '8109a57ccb22501857a73162577cd1c4f5a2f885ee6cae6e4f457cb1efefc53f', front: '+z', length: 4.985, steeringAt: { centre: [0.44, 1.27, 0.48], axis: [0, -0.415, 0.91], radius: 0.18 }, nearTris: 40000, farTris: 4000 },
  { id: 'bmw_7_e38', name: 'BMW 7 Series (E38)', src: 'BMW 7 SERIES.glb', sha256: 'c50898b4fc9a8983d03f5da6a2b09e8239faf009a080ddbe98c0dd878515826c', front: '+z', length: 4.98, nearTris: 36000, farTris: 4000 },
  { id: 'suburban', name: 'Chevrolet Suburban', src: 'Chevrolet Suburban.glb', sha256: '44b82d0ef34649f1dfe00765f29ef9196771c7351cf68a5f44f4f9c105b0e68f', front: '-x', length: 5.65, steeringAt: { centre: [0.42, 1.25, 0.81], axis: [0, -0.295, 0.956], radius: 0.18 }, nearTris: 36000, farTris: 4000 },
  { id: 'maybach_vision6', name: 'Mercedes-Maybach Vision 6', src: 'Mercedes Maybach Vision 6 only.glb', sha256: '4526cd07d5ac64508bab6b67ff27bc96d58e1e68053a80b5b01c4e1446c18bfe', front: '+z', length: 5.70, mirrorX: true, nearTris: 40000, farTris: 4000 },
  { id: 'cyber_car', name: 'Cyber Car', src: 'cyber car 01.glb', sha256: '3f8019d73f61b28a3be75510fe09b50beefd5044ed519f3635f9d9e2189663ad', front: '-x', length: 5.0, nearTris: 40000, farTris: 4000 },
  { id: 'defender_130', name: 'Land Rover Defender 130', src: 'land rover defender.glb', sha256: '808fa285c7d821d4c0f7aa24112b86ebc7fd67efbf78d1fccbcb26486c2e3955', front: '+z', length: 5.37, nearTris: 40000, farTris: 4000 },
].map((c) => ({ ...c, suppliedFrom: SUPPLIED, licence: 'user-supplied', author: 'User upload', sourceUrl: `assets/source/vehicles/${c.src}` }));
