/**
 * Player-visible text renamed since earlier builds: real agencies (EFCC, DSS, Nigeria Police), the rejected stand-in agency
 * name 'Anti-Graft Bureau' (now 'Capital Integrity Taskforce', 16 Dec 2026), naira spraying (scattering notes is an offence
 * under the CBN Act s.21; the game now has handed-over cash tips), a real club brand
 * (Club Cubana), crime-glamour career, crew and weapon names, real streets used as crime scenes, and companions that
 * shared names with street NPCs. Saves keep wallet history and gist posts as plain text, so demoEconomy.hydrate passes
 * them through withCurrentText. Longer phrases first. No imports, so tests/geo can load this file with plain `node --test`.
 */
export const RETIRED_TEXT: ReadonlyArray<readonly [string, string]> = [
  ['EFCC Cartel Stash Seizure on Monrovia St', 'Capital Integrity Taskforce Evidence Handover'],
  ['Midnight Cartel Package Drop (Aminu Kano)', 'Return the Stolen Goods'],
  ['VIP Kidnap & Ransom Intercept on Dokolo Close', 'Rescue Run: Bring the Hostage Home'],
  ['EFCC & Police Crackdown', 'Capital Integrity Taskforce Crackdown'],
  ['Joint tactical teams swept cartel safehouses. Street Heat cleared to 0% and assets forfeited to Treasury.',
    'Taskforce investigators raided underworld hideouts. Street Heat cleared to 0% and recovered assets returned to the Treasury.'],
  // 'Anti-Graft Bureau' was itself retired on 16 Dec 2026: saves from builds that used it end at the new name too.
  ['Bureau investigators raided underworld hideouts.', 'Taskforce investigators raided underworld hideouts.'],
  ['Anti-Graft Bureau', 'Capital Integrity Taskforce'],
  ['DSS / Tactical Escort Rifle', 'Tactical Escort Carbine'],
  ['Syndicate Automatic Rifle', 'Unregistered Automatic Rifle'],
  ['DSS Bounty Desk', 'Abuja Safety Reward Fund'],
  ['DSS bounty paid', 'safety reward paid'],
  ['Chokehold Gang bounty', 'Chokehold Gang reward'],
  ['Nigeria Police Force (Licensing)', 'Firearms Licensing Office'],
  ['Club Cubana · Wuse II VIP Stage', 'Wuse II VIP Lounge Stage'],
  ['Club Cubana VIP Lounge', 'Wuse II VIP Lounge'],
  ['at Club Cubana Wuse II!', 'at the Wuse II VIP Lounge!'],
  ['Cartel Syndicate', 'Underworld'],
  ['rising Street Runner', 'rising Drifter'],
  ['a Street Runner shuts', 'a Drifter shuts'],
  ['Nightlife Enforcer', 'Fixer'],
  ['Syndicate Capo', 'Turned Witness'],
  ['Cartel Kingpin', 'Reformed Mentor'],
  ['Rising Starboy', 'Rising Star'],
  ['Abuja Apex Syndicate', 'Abuja Apex Crew'],
  ['(Cartel Runner)', '(Lookout)'],
  ['VIP table with Chioma', 'VIP table with Ebele'],
  ['VIP table with Amaka', 'VIP table with Nneka'],
  ['VIP table with Zainab', 'VIP table with Hadiza'],
  ['3AM? Chioma Spotted!', '3AM? Ebele Spotted!'],
  ['3AM? Amaka Spotted!', '3AM? Nneka Spotted!'],
  ['3AM? Zainab Spotted!', '3AM? Hadiza Spotted!'],
  ['Abuja big boy', 'Abuja big name'],
  // Naira spraying retired on 16 Dec 2026 (CBN Act s.21): cash is tipped, handed over, never thrown.
  ['Naira Rain on Adetokunbo Ademola!', 'Rooftop Owambe Lights Up Wuse II!'],
  ['Naira Rain on the Wuse II Rooftops!', 'Rooftop Owambe Lights Up Wuse II!'],
  ['with crisp mint bundles and Cuban gold', 'in fresh aso-ebi and Cuban gold'],
  ['Bottle Service & Naira Rain in Wuse II!', 'Bottle Service & Owambe Vibes in Wuse II!'],
  ['Naira raining on the dance floor', "gifts piled high at the couple's table"],
  ['💸 Money Rain! ', '🤝 Big Heart! '],
  [' Sprayed Live on the Street!', ' Tip for a street vendor!'],
  ['Crisp green notes flying in the air as a ', 'A '],
  [' shuts down the block (', ' tipped a street vendor, hand to hand ('],
  ['Sprayed Cash (Owambe / Street Flex)', 'Cash tip for a street vendor'],
  ['Abuja Street Crowd', 'Street Vendor'],
  // The invented "CBD" venues became fictional venues on real Wuse II buildings (tile wuse2-s1, 16 Dec 2026).
  ['Mega Corporate Merger Closed in Abuja CBD!', 'Mega Corporate Merger Closed at Harmattan Towers!'],
  ['Financial Towers boardroom deal', 'Harmattan Towers boardroom deal'],
  ['Abuja Glass Financial Towers', 'Harmattan Towers'],
  ['Central Commercial Vault', 'Irongate Bullion Vault'],
  ['CBD Corporate Merger', 'Harmattan Towers Corporate Merger'],
];

/** Rewrites retired phrases in one saved line of text; text without them is returned unchanged. */
export function withCurrentText(text: string): string {
  let out = text;
  for (const [retired, current] of RETIRED_TEXT) if (out.includes(retired)) out = out.split(retired).join(current);
  return out;
}
