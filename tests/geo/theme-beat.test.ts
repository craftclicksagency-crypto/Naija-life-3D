/** The game's own songs (tools/audio/theme): complete loops, in key, and the same songs on the car radio and on disk. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { SONGS, secondsOf } from '../../tools/audio/theme/songs.ts';
import { timeOf } from '../../tools/audio/theme/synth.ts';
import { GAME_SONGS, loopSeconds } from '../../apps/client/src/engine/audio/songs.ts';
import { createNaijaBeatsStore, seededChartTracks } from '../../apps/client/src/gameplay/naijaBeatsCore.ts';

test('every song is a full loop: each bar has sound, notes come in order and none starts past the end', () => {
  for (const s of SONGS) {
    const end = s.bars * 16;
    for (let b = 0; b < s.bars; b++) assert.ok(s.notes.some((n) => Math.floor(n.at / 16) === b), `${s.id} bar ${b} is empty`);
    for (let i = 1; i < s.notes.length; i++) assert.ok(s.notes[i].at >= s.notes[i - 1].at, s.id);
    for (const n of s.notes) assert.ok(n.at >= 0 && n.at < end && n.len > 0 && n.level > 0 && n.level <= 1 && timeOf(n.at, s) < secondsOf(s), `${s.id} ${n.voice} at ${n.at}`);
  }
});

test('every tuned note and chord is in the song\'s key, and a tune plays one note at a time', () => {
  const tuned = new Set(['bass', 'guitar', 'whistle', 'sub808', 'funk', 'pulse', 'arp', 'bell', 'wood', 'saw', 'flute']);
  for (const s of SONGS) {
    const ok = (m: number, at: number) => s.key.includes(m % 12) || (s.borrowed && Math.floor(at / 16) % 4 === s.borrowed.bar && m % 12 === s.borrowed.note);
    for (const n of s.notes) for (const m of [...(tuned.has(n.voice) ? [n.midi] : []), ...(n.chord ?? [])]) assert.ok(ok(m, n.at), `${s.id}: ${n.voice} ${m} in bar ${Math.floor(n.at / 16)}`);
    for (const v of ['whistle', 'saw', 'flute', 'sub808']) {
      const line = s.notes.filter((n) => n.voice === v);
      for (let i = 1; i < line.length; i++) assert.ok(line[i - 1].at + line[i - 1].len <= line[i].at, `${s.id}: ${v} overlaps at ${line[i].at}`);
    }
  }
});

test('the radio has the same six songs, first on the list, each with its file; "next" walks through them', () => {
  assert.deepEqual(GAME_SONGS.map((s) => s.id).sort(), SONGS.map((s) => s.id).sort());
  for (const g of GAME_SONGS) {
    const s = SONGS.find((x) => x.id === g.id)!;
    assert.equal(g.bpm, s.bpm); assert.equal(g.bars, s.bars); assert.equal(loopSeconds(g), secondsOf(s));
    const file = fs.readFileSync(new URL(`../../apps/client/public${g.file}`, import.meta.url));
    assert.ok(file[0] === 0xff && (file[1] & 0xf6) === 0xf0, `${g.file} is AAC`);
  }
  const heard: string[] = [], quiet = () => undefined;
  const store = createNaijaBeatsStore({ payFromWallet: () => ({ ok: true }), creditWallet: () => ({ ok: true }), addClout: () => 0, postGist: quiet, playTrackAudio: (t) => { heard.push(t.id); }, stopTrackAudio: quiet });
  store.toggleRadioPlay(); for (let i = 0; i < 5; i++) store.nextRadioTrack();
  assert.deepEqual(heard, GAME_SONGS.map((s) => s.id));
  assert.equal(new Set(seededChartTracks().map((t) => t.id)).size, GAME_SONGS.length + 3);
});
