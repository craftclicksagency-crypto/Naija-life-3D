# World registry

The registry lives in `packages/shared/src/worldRegistry.ts`, is tested by `tests/geo/world-registry.test.ts`, and is exported from `@naija-life/shared`.

## Records

**`WorldDef`.** The two worlds:
- `abuja-estate`: fictional, with its own street frame;
- `abuja-geo`: geographic, using the NL-WUSE2-TM frame.

**`DistrictDef`** fields:

| Field | Meaning |
|---|---|
| `id`, `displayName` | Unique id; in-game name |
| `world` | Which world the district belongs to (coordinate frame) |
| `status` | `playable` / `in-development` / `planned` |
| `bounds` | Extent of the data the game has (world metres), with evidence and a note; `null` when none |
| `coverage` | `none` / `sample` / `full` / `fictional`, with a note |
| `mapData` | Data files and their evidence levels |
| `roadGraph` | Road graph module (client), or `null` |
| `landmarks` | Places registry id, or `null` |
| `spawns` | Spawn points (world position, heading, source, evidence) |
| `entry` | Client loader key (`world/worldLoaders.ts`), or `null` |
| `connectedTo` | Districts reachable without a loading transition; empty until connecting data exists |

**Helpers:**
- `districtById`, `playableDistricts`, `worldOf`, `DEFAULT_DISTRICT` (`abuja-estate`);
- `districtGeoBounds`: lat/lon corners through the frame's projection;
- `districtAt(world, x, z)`;
- `validateRegistry()`, which checks unique ids, known worlds, playable districts having a loader, playable geographic districts having bounds and a spawn, spawns inside bounds, valid connections, and planned districts claiming no data.

## Current content

| District | Status | Data |
|---|---|---|
| Abuja Estate | playable (default) | fictional street (`world/streetlife`) |
| Wuse II | playable | benchmark sample: 193 OSM footprints, 88 OSM roads, Copernicus terrain; bounds `[-1949, -1605]`–`[-1349, -1005]` m (NL-WUSE2-TM) |
| Wuse I, Garki, Maitama, Asokoro, Central Business District, Jabi, Utako, Wuye, Gwarinpa, Guzape, Katampe, Jahi, Apo, Lokogoma, Lugbe | planned | none: no bounds, spawns or data are claimed |

The Wuse II spawn is on the Ajesa Street sidewalk; a test confirms it lies on the GEO-3A sidewalk layer. It is ARTISTIC: a chosen spot, not a surveyed one.
