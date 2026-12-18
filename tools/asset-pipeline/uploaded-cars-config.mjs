/**
 * The owner's uploaded cars of 16 Dec 2026, for sale at the Car Dealer (owner decision, 16 Dec 2026: all seven go
 * into the dealership collection; the 2021 Cadillac Escalade also carries the President in the convoy), and the five
 * uploads of 18 Dec 2026 (EQS, Civic Type R, Cullinan, Dawn, Cybertruck; also rigged, VR03 in vehicleRigs.ts).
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
const SUPPLIED_18 = 'Owner upload, 18 Dec 2026 (source page, creator and licence not given)';

export const UPLOADED = [
  { id: 'escalade_2021', name: '2021 Cadillac Escalade', src: '2021 cadillac escalade.glb', sha256: 'cc6c60d2ceb9cef35d011c9cf28c282e3dab973a8efdee5740c872130b6d8c4a', front: '+z', length: 5.38, steeringAt: { centre: [0.41, 1.33, 0.63], axis: [0, -0.364, 0.931], radius: 0.18 }, nearTris: 40000, farTris: 4000 },
  { id: 'land_cruiser_2022', name: '2022 Toyota Land Cruiser', src: '2022 Toyota Land cruiser.glb', sha256: '8109a57ccb22501857a73162577cd1c4f5a2f885ee6cae6e4f457cb1efefc53f', front: '+z', length: 4.985, steeringAt: { centre: [0.44, 1.27, 0.48], axis: [0, -0.415, 0.91], radius: 0.18 }, nearTris: 40000, farTris: 4000 },
  { id: 'bmw_7_e38', name: 'BMW 7 Series (E38)', src: 'BMW 7 SERIES.glb', sha256: 'c50898b4fc9a8983d03f5da6a2b09e8239faf009a080ddbe98c0dd878515826c', front: '+z', length: 4.98, nearTris: 36000, farTris: 4000 },
  { id: 'suburban', name: 'Chevrolet Suburban', src: 'Chevrolet Suburban.glb', sha256: '44b82d0ef34649f1dfe00765f29ef9196771c7351cf68a5f44f4f9c105b0e68f', front: '-x', length: 5.65, steeringAt: { centre: [0.42, 1.25, 0.81], axis: [0, -0.295, 0.956], radius: 0.18 }, nearTris: 36000, farTris: 4000 },
  { id: 'maybach_vision6', name: 'Mercedes-Maybach Vision 6', src: 'Mercedes Maybach Vision 6 only.glb', sha256: '4526cd07d5ac64508bab6b67ff27bc96d58e1e68053a80b5b01c4e1446c18bfe', front: '+z', length: 5.70, mirrorX: true, nearTris: 40000, farTris: 4000 },
  { id: 'cyber_car', name: 'Cyber Car', src: 'cyber car 01.glb', sha256: '3f8019d73f61b28a3be75510fe09b50beefd5044ed519f3635f9d9e2189663ad', front: '-x', length: 5.0, nearTris: 40000, farTris: 4000 },
  { id: 'defender_130', name: 'Land Rover Defender 130', src: 'land rover defender.glb', sha256: '808fa285c7d821d4c0f7aa24112b86ebc7fd67efbf78d1fccbcb26486c2e3955', front: '+z', length: 5.37, nearTris: 40000, farTris: 4000 },
  // the owner's uploads of 18 Dec 2026: no source page, creator or licence given or embedded. Node names suggest
  // the EQS (…_lod00_…_alphaadd_layer70_nozwrite), the Dawn and the Civic (Calliper1_Gloss_A(Clone), Wheel1A_3D) were
  // extracted from commercial games, and the Cybertruck is a Sketchfab export: rights unverified, release blocked
  { id: 'eqs_580_2021', name: '2021 Mercedes-Benz EQS 580 4MATIC', src: '2021_mercedes_eqs_580_4matic.glb', sha256: '8cb98153889fbb04eadbfec24d2c92999fd9e993e64863ed537135fea40c5f38', front: '+z', length: 5.216, nearTris: 40000, farTris: 4000, supplied: SUPPLIED_18 },
  { id: 'civic_type_r', name: 'Honda Civic Type R (FK8)', src: 'Honda civic type r.glb', sha256: '3d8df144edf5ae2fa70cfce441fc4b246209486f2245fc5212056a1f2c82806d', front: '+z', length: 4.557, nearTris: 40000, farTris: 4000, supplied: SUPPLIED_18 },
  { id: 'cullinan', name: 'Rolls-Royce Cullinan', src: 'Rolls Royce Cullinan.glb', sha256: '0b628f42bba1ca35b41bb53c7b2f7afd17a5bb11dc905c14e61dbec24a42738a', front: '+z', length: 5.341, nearTris: 40000, farTris: 4000, supplied: SUPPLIED_18 },
  { id: 'dawn_2016', name: '2016 Rolls-Royce Dawn', src: 'Rolls Royce Dawn 2016.glb', sha256: 'f3801695f987764c765ada32d4c6dcb56cd0bf690ece9435236ff6a2d8fcce24', front: '+z', length: 5.285, nearTris: 40000, farTris: 4000, supplied: SUPPLIED_18 },
  { id: 'cybertruck', name: 'Tesla Cybertruck', src: 'Tesla Cybertruck.glb', sha256: 'a68689821298bb3c7a111eb36a427ae12de32107205e45c88744e1689f396c52', front: '+z', length: 5.683, nearTris: 40000, farTris: 4000, supplied: SUPPLIED_18 },
].map(({ supplied, ...c }) => ({ ...c, suppliedFrom: supplied ?? SUPPLIED, licence: 'user-supplied', author: 'User upload', sourceUrl: `assets/source/vehicles/${c.src}` }));
