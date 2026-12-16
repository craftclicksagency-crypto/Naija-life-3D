import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

// Runtime state, greetings and snapshots are keyed by NPC id: two residents with one id would share it.
// (Read from the source: streetNpcs.ts uses extensionless imports that plain `node --test` cannot load.)
test('street NPCs each have their own id and name', () => {
  const src = fs.readFileSync(new URL('../../apps/client/src/gameplay/streetNpcs.ts', import.meta.url), 'utf8');
  const ids = [...src.matchAll(/id: '(npc_[a-z0-9_]+)'/g)].map((m) => m[1]);
  assert.ok(ids.length >= 9, `found ${ids.length} NPC ids`);
  assert.equal(new Set(ids).size, ids.length, `duplicate NPC ids: ${ids.filter((id, i) => ids.indexOf(id) !== i).join(', ')}`);
  const names = [...src.matchAll(/id: 'npc_[a-z0-9_]+',\s*name: '([^']+)'/g)].map((m) => m[1]);
  assert.equal(new Set(names).size, names.length, `duplicate NPC names: ${names.filter((n, i) => names.indexOf(n) !== i).join(', ')}`);
});

// The Estate Link joins the two districts, so a player can meet both casts within a minute's walk.
test('Estate residents do not share a name with a Wuse II resident', () => {
  const read = (file: string) => fs.readFileSync(new URL('../../apps/client/src/' + file, import.meta.url), 'utf8');
  const estate = [...read('gameplay/streetNpcs.ts').matchAll(/id: 'npc_[a-z0-9_]+',\s*name: '([^']+)'/g)].map((m) => m[1]);
  const wuseSrc = read('world/wuse2/wuse2Npcs.ts');
  const wuse = [...wuseSrc.matchAll(/name: '([A-Z][a-z]+)'/g), ...wuseSrc.matchAll(/\['([A-Z][a-z]+)', '#/g)].map((m) => m[1]);
  assert.ok(estate.length >= 9 && wuse.length >= 20, `read ${estate.length} Estate and ${wuse.length} Wuse II names`);
  assert.deepEqual(estate.filter((n) => wuse.includes(n)), []);
});


// Dating companions are their own characters: none shares a first name with an Estate or Wuse II resident.
test('Companions do not share a name with a street NPC', async () => {
  const { COMPANIONS } = await import('../../apps/client/src/gameplay/romanceCore.ts');
  const read = (file: string) => fs.readFileSync(new URL('../../apps/client/src/' + file, import.meta.url), 'utf8');
  const estate = [...read('gameplay/streetNpcs.ts').matchAll(/id: 'npc_[a-z0-9_]+',\s*name: '([^']+)'/g)].map((m) => m[1]);
  const wuseSrc = read('world/wuse2/wuse2Npcs.ts');
  const wuse = [...wuseSrc.matchAll(/name: '([A-Z][a-z]+)'/g), ...wuseSrc.matchAll(/\['([A-Z][a-z]+)', '#/g)].map((m) => m[1]);
  const npcs = new Set([...estate, ...wuse]);
  assert.ok(npcs.size >= 29, `read ${npcs.size} NPC names`);
  assert.deepEqual(COMPANIONS.map((c: { name: string }) => c.name).filter((n: string) => npcs.has(n)), []);
});
