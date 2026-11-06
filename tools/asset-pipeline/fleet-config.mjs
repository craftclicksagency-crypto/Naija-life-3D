/**
 * The approved vehicle collection (user decision, 2026-10-26): six cars, supplied from
 * `E:\NAIJA LIFE\3D CARS`. The files are byte-identical to those in assets/source/vehicles (SHA-256
 * below), which build-fleet.mjs reads; the sources are never modified.
 *
 * Dropped by the user and never built:
 *  - Buick Riviera: CC-BY-NC-SA 4.0, non-commercial;
 *  - corolla.glb, Hiace.glb: no licence recorded.
 *
 * `front`: the source-space direction of the nose. `length`: the real car's length in metres (sets
 * the scale). `remove`: stray source nodes (e.g. a backdrop plane). Budgets suit an Intel HD 530/620:
 * near ≤ 40k triangles with the interior; far ≤ 4k, one material.
 */
export const FLEET = [
  { id: 'w201_1982', name: '1982 Mercedes-Benz W201', src: '1982_mercedes_w201.glb', sha256: '8cab37678ab04a1ee5e1d37a84d645bd631f5855cd5b3ee69ab373dfdf67c1f2', front: '+z', length: 4.42, nearTris: 38000, farTris: 4000 },
  { id: 'century_1997', name: '1997 Toyota Century', src: '1997_toyota_century.glb', sha256: '5c72f755a486bfff6a8054f9c70f5c43b3e115129a6d90c5a11eb6a0c4ffe889', front: '+z', length: 5.27, nearTris: 36000, farTris: 4000 },
  { id: 'gr_corolla_2023', name: '2023 Toyota GR Corolla', src: '2023_toyota_gr_corolla (1).glb', sha256: '47feb3fddd7d6253a7e251a28784e1b58487d6e6d6e55ae0503d46823f8476fc', front: '-x', length: 4.41, nearTris: 36000, farTris: 4000 },
  { id: 'supra_1987', name: '1987 Toyota Supra Turbo', src: '1987_toyota_supra_turbo.glb', sha256: '2a423eed943d1a9b4ef35a83558734964a0944c02255be36c4e93e1b7bc03f71', front: '-z', length: 4.62, nearTris: 30000, farTris: 3500 },
  { id: 'm3_e36', name: 'BMW E36 M3', src: 'bmw_e36_m3.glb', sha256: '39347b4b1cff7df44670fe154d5cbe05758ed2d3ef798492b68559882f82f344', remove: ['Object_18'], front: '+z', length: 4.43, nearTris: 30000, farTris: 4000 },
  { id: 'firebird_1970', name: '1970 Pontiac Firebird Trans Am', src: '1970_pontiac_firebird_trans_am.glb', sha256: '1204a1d0725a066f379ba416b4e07fe72edb3d98485886e5879c6ab6a2c64172', front: '-x', length: 4.87, nearTris: 38000, farTris: 4000 },
];
