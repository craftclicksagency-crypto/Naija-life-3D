import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { RETIRED_TEXT, withCurrentText } from '../../apps/client/src/gameplay/retiredText.ts';
import { seededFactionMissions } from '../../apps/client/src/gameplay/missionsCore.ts';
import { CAREER_PILLARS } from '../../packages/shared/src/character.ts';

const REAL = /\b(EFCC|ICPC|DSS|NDLEA|NSCDC|CBN)\b|Nigeria Police|Central Bank|Cubana|Starboy/;
/** The owner rejected this stand-in agency name on 16 Dec 2026; the fictional agency is the Capital Integrity Taskforce. */
const RETIRED_AGENCY = /Anti-Graft Bureau/i;
/** Spraying (throwing or scattering) naira notes is an offence under the CBN Act s.21: the game tips cash, handed over. */
const SPRAYING = /spray|money rain|naira rain|make it rain|naira raining|notes flying/i;

test('saved text from earlier builds is rewritten, and the rewrite is idempotent', () => {
  assert.equal(withCurrentText('Mission Payout: EFCC Cartel Stash Seizure on Monrovia St'), 'Mission Payout: Capital Integrity Taskforce Evidence Handover');
  assert.equal(withCurrentText('DSS Bounty Desk'), 'Abuja Safety Reward Fund');
  assert.equal(withCurrentText('🥂 VIP Champagne Popping at Club Cubana Wuse II!'), '🥂 VIP Champagne Popping at the Wuse II VIP Lounge!');
  assert.equal(withCurrentText('Recruited Ada (Cartel Runner)'), 'Recruited Ada (Lookout)');
  assert.equal(withCurrentText('Groceries at Mama Chidi'), 'Groceries at Mama Chidi');
  for (const [retired, current] of RETIRED_TEXT) {
    assert.equal(withCurrentText(retired), current, retired);
    assert.equal(withCurrentText(current), current, `new text must not contain a retired phrase: ${current}`);
    assert.doesNotMatch(current, REAL, current);
    assert.doesNotMatch(current, RETIRED_AGENCY, current);
    assert.doesNotMatch(current, SPRAYING, current);
  }
});

test('the Anti-Graft Bureau is renamed: EFCC-era and Bureau-era saves both end at the Capital Integrity Taskforce', () => {
  const NEW = 'Capital Integrity Taskforce';
  // Mission payouts written by the EFCC-era build and by the Anti-Graft Bureau build.
  assert.equal(withCurrentText('Mission Payout: EFCC Cartel Stash Seizure on Monrovia St'), `Mission Payout: ${NEW} Evidence Handover`);
  assert.equal(withCurrentText('Mission Payout: Anti-Graft Bureau Evidence Handover'), `Mission Payout: ${NEW} Evidence Handover`);
  // Crackdown gist headline and body from both builds.
  assert.equal(withCurrentText('🚨 EFCC & Police Crackdown: ₦12,000 Seized in Abuja!'), `🚨 ${NEW} Crackdown: ₦12,000 Seized in Abuja!`);
  assert.equal(withCurrentText('🚨 Anti-Graft Bureau Crackdown: ₦12,000 Seized in Abuja!'), `🚨 ${NEW} Crackdown: ₦12,000 Seized in Abuja!`);
  const body = 'Taskforce investigators raided underworld hideouts. Street Heat cleared to 0% and recovered assets returned to the Treasury.';
  assert.equal(withCurrentText('Joint tactical teams swept cartel safehouses. Street Heat cleared to 0% and assets forfeited to Treasury.'), body);
  assert.equal(withCurrentText('Bureau investigators raided underworld hideouts. Street Heat cleared to 0% and recovered assets returned to the Treasury.'), body);
  for (const old of ['EFCC & Police Crackdown', 'Anti-Graft Bureau Chair', 'Order Anti-Graft Bureau Raid']) {
    assert.doesNotMatch(withCurrentText(old), /EFCC|Anti-Graft|Bureau/, old);
  }
});

test('saved naira-spraying text becomes a handed-over tip', () => {
  assert.equal(withCurrentText('💸 Money Rain! ₦1,000 Sprayed Live on the Street!'), '🤝 Big Heart! ₦1,000 Tip for a street vendor!');
  assert.equal(
    withCurrentText('Crisp green notes flying in the air as a Street Runner shuts down the block (+15 ⭐ Clout)!'),
    'A Drifter tipped a street vendor, hand to hand (+15 ⭐ Clout)!',
  );
  assert.equal(
    withCurrentText('Crisp green notes flying in the air as a Ward Councillor shuts down the block (+30 ⭐ Clout)!'),
    'A Ward Councillor tipped a street vendor, hand to hand (+30 ⭐ Clout)!',
  );
  assert.equal(withCurrentText('Sprayed Cash (Owambe / Street Flex)'), 'Cash tip for a street vendor');
  assert.equal(withCurrentText('Abuja Street Crowd'), 'Street Vendor');
  assert.equal(withCurrentText('🍾 Bottle Service & Naira Rain in Wuse II!'), '🍾 Bottle Service & Owambe Vibes in Wuse II!');
  assert.equal(withCurrentText('Naira Rain on Adetokunbo Ademola! 💸'), 'Rooftop Owambe Lights Up Wuse II! 💸');
  assert.equal(withCurrentText('Naira Rain on the Wuse II Rooftops! 💸'), 'Rooftop Owambe Lights Up Wuse II! 💸');
  assert.equal(
    withCurrentText('Aso-ebi everywhere, Naira raining on the dance floor — Wuse II stood still (+60 ⭐).'),
    "Aso-ebi everywhere, gifts piled high at the couple's table — Wuse II stood still (+60 ⭐).",
  );
});

test('seeded missions name no agency or crime, and Underworld/anti-graft missions name no real street', () => {
  const streets = /Monrovia|Aminu Kano|Dokolo|Adetokunbo|Ajesa|Kashim/;
  for (const m of seededFactionMissions()) {
    const text = [m.title, ...m.objectives.flatMap((o) => [o.label, o.actionLabel ?? '', o.itemLabel ?? ''])].join(' | ');
    assert.doesNotMatch(text, /EFCC|DSS|Cartel|Kidnap|Ransom|Stash|getaway|Cubana/i, m.id);
    if (m.category === 'cartel' || m.id === 'fac_pol_efcc') assert.doesNotMatch(text, streets, m.id);
  }
  assert.equal(CAREER_PILLARS.cartel.label, 'Underworld');
});

test('no non-comment source line names a real agency, the retired Anti-Graft Bureau, Club Cubana, a star nickname or naira spraying', () => {
  const hits: string[] = [];
  const walk = (dir: string) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) {
        if (p.replace(/\\/g, '/') !== 'apps/client/src/dev') walk(p);
        continue;
      }
      if (!/\.tsx?$/.test(e.name) || e.name === 'retiredText.ts') continue;
      fs.readFileSync(p, 'utf8').split('\n').forEach((line, i) => {
        const t = line.trim();
        if (t.startsWith('//') || t.startsWith('*') || t.startsWith('/*') || line.includes('retired text')) return;
        if (REAL.test(line) || RETIRED_AGENCY.test(line) || SPRAYING.test(line)) hits.push(`${p}:${i + 1}: ${t}`);
      });
    }
  };
  ['apps/client/src', 'packages/shared/src'].forEach(walk);
  assert.deepEqual(hits, []);
});
