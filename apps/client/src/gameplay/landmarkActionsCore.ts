export type LandmarkPhoneApp = 'naijabeats' | 'dealership';

export interface LandmarkActionDef {
  id: string;
  label: string;
  description: string;
}

export interface LandmarkActionResult {
  ok: boolean;
  message: string;
  openPhoneApp?: LandmarkPhoneApp;
}

export interface LandmarkEnv {
  sprayCash: (amount: number) => { ok: true } | { ok: false; message: string };
  payForService: (vendorId: string, vendorName: string, description: string, amount: number) => { ok: true } | { ok: false; message: string };
  creditEarnings: (sourceId: string, sourceName: string, description: string, amount: number) => { ok: true } | { ok: false; message: string };
  addClout: (amount: number, reason?: string) => number;
  addHeat: (amount: number, reason?: string) => number;
  postGist: (input: { tag: 'CLOUT' | 'SCANDAL' | 'POLITICS' | 'CRIME' | 'WHIP'; headline: string; body: string; cloutDelta?: number }) => void;
  meetTopCompanion: () => { ok: boolean; companionName?: string };
  spinTopTrack: () => { ok: true; title: string; artist: string } | { ok: false; message: string };
  claimRoyalties: () => { ok: true; amount: number } | { ok: false; message: string };
  boostApproval: (delta: number) => number;
  hasEquippedWeapon: () => boolean;
}

export function landmarkActionsFor(venueId: string): LandmarkActionDef[] {
  switch (venueId) {
    case 'w2-nightclub':
      return [
        {
          id: 'spray-dancefloor',
          label: '💸 Spray Naira on Dancefloor (₦1,000 → +20 ⭐ Clout)',
          description: 'Make it rain crisp Naira notes on the VIP dancefloor.',
        },
        {
          id: 'vip-table',
          label: '🥂 Order VIP Champagne Table (₦5,000 → +45 ⭐ Clout & Meet VIP Companion)',
          description: 'Reserve a bottle-service booth and network with Abuja VIPs.',
        },
        {
          id: 'request-top-track',
          label: '🎵 Request Current NaijaBeats #1 Track',
          description: 'Spin the #1 chart-topping Abuja anthem on the club speakers.',
        },
      ];
    case 'w2-studio':
      return [
        {
          id: 'open-ai-studio',
          label: '🎹 Open AI Beat Studio',
          description: 'Synthesize Afrobeats, Amapiano, or Street-Pop tracks.',
        },
        {
          id: 'upload-real-track',
          label: '🎙️ Upload Real Artist Track',
          description: 'Publish your real song to Abuja radio & 3D billboards.',
        },
        {
          id: 'claim-royalties',
          label: '💰 Claim Streaming Royalties',
          description: 'Collect unclaimed NaijaBeats streaming payouts.',
        },
      ];
    case 'w2-showroom':
      return [
        {
          id: 'open-dealership',
          label: '🏎️ Browse Abuja Luxury Auto Dealership',
          description: 'Inspect specs, test-drive, and purchase cars.',
        },
      ];
    case 'cbd-eagle-square':
      return [
        {
          id: 'presidential-rally',
          label: '🇳🇬 Host a National Presidential Rally (+25% Approval, +60 ⭐ Clout)',
          description: 'Address the nation from the Eagle Square ceremonial podium.',
        },
        {
          id: 'attend-national-event',
          label: '🎺 Attend National Event (+15 ⭐ Clout)',
          description: 'Join the national parade and celebration.',
        },
      ];
    case 'cbd-skyscrapers':
      return [
        {
          id: 'corporate-merger',
          label: '🏙️ Execute Corporate Merger / Dividend Payout (+₦12,000, +40 ⭐ Clout)',
          description: 'Close a high-rise boardroom deal in the Financial Towers.',
        },
      ];
    case 'cbd-vault':
      return [
        {
          id: 'vault-heist',
          label: '💣 High-Stakes Vault Heist (+₦30,000, +40 🔥 Heat)',
          description: 'Requires an equipped weapon from the Armory.',
        },
        {
          id: 'bullion-escort',
          label: '🛡️ Armored Bullion Escort (+₦18,000, +45 ⭐ Clout)',
          description: 'Run a high-security Central Bank bullion transfer.',
        },
      ];
    default:
      return [];
  }
}

export function executeLandmarkActionWith(env: LandmarkEnv, venueId: string, actionId: string): LandmarkActionResult {
  if (venueId === 'w2-nightclub') {
    if (actionId === 'spray-dancefloor') {
      const r = env.sprayCash(1000);
      if (!r.ok) return { ok: false, message: r.message };
      env.addClout(5, 'Club Cubana dancefloor bonus');
      return { ok: true, message: '💸 Sprayed ₦1,000 on the Club Cubana dancefloor! +20 ⭐ Clout.' };
    }
    if (actionId === 'vip-table') {
      const pay = env.payForService(
        'w2-nightclub',
        'Club Cubana VIP Lounge',
        'VIP Champagne Table',
        5000,
      );
      if (!pay.ok) return { ok: false, message: pay.message };
      env.addClout(45, 'Club Cubana VIP Champagne Table');
      const met = env.meetTopCompanion();
      env.postGist({
        tag: 'CLOUT',
        headline: '🥂 VIP Champagne Popping at Club Cubana Wuse II!',
        body: `Spotted at a ₦5,000 VIP table${met.companionName ? ` with ${met.companionName}` : ''}. +45 ⭐ Clout!`,
        cloutDelta: 45,
      });
      return {
        ok: true,
        message: met.ok && met.companionName
          ? `🥂 VIP Champagne Table secured! +45 ⭐ Clout & met ${met.companionName}.`
          : '🥂 VIP Champagne Table secured! +45 ⭐ Clout.',
      };
    }
    if (actionId === 'request-top-track') {
      const res = env.spinTopTrack();
      if (!res.ok) return { ok: false, message: res.message };
      return { ok: true, message: `🎵 Now spinning #1 NaijaBeats hit: "${res.title}" by ${res.artist}!` };
    }
  }

  if (venueId === 'w2-studio') {
    if (actionId === 'open-ai-studio') {
      return { ok: true, message: '🎹 Opening NaijaBeats AI Studio...', openPhoneApp: 'naijabeats' };
    }
    if (actionId === 'upload-real-track') {
      return { ok: true, message: '🎙️ Opening NaijaBeats Artist Upload...', openPhoneApp: 'naijabeats' };
    }
    if (actionId === 'claim-royalties') {
      const r = env.claimRoyalties();
      return r.ok
        ? { ok: true, message: `💰 Claimed ₦${r.amount.toLocaleString()} in streaming royalties!` }
        : { ok: false, message: r.message };
    }
  }

  if (venueId === 'w2-showroom') {
    if (actionId === 'open-dealership') {
      return { ok: true, message: '🏎️ Opening Abuja Luxury Auto Dealership...', openPhoneApp: 'dealership' };
    }
  }

  if (venueId === 'cbd-eagle-square') {
    if (actionId === 'presidential-rally') {
      const nextApproval = env.boostApproval(25);
      env.addClout(60, 'Eagle Square Presidential Rally');
      env.postGist({
        tag: 'POLITICS',
        headline: `🇳🇬 Historic Rally at Eagle Square! (${nextApproval}% Approval)`,
        body: 'Crowds packed Abuja CBD for the national address. +25% Approval & +60 ⭐ Clout!',
        cloutDelta: 60,
      });
      return {
        ok: true,
        message: `🇳🇬 National Rally at Eagle Square complete! Approval ${nextApproval}% (+25%), +60 ⭐ Clout.`,
      };
    }
    if (actionId === 'attend-national-event') {
      env.addClout(15, 'Eagle Square National Event');
      return { ok: true, message: '🎺 Attended the Eagle Square National Parade! +15 ⭐ Clout.' };
    }
  }

  if (venueId === 'cbd-skyscrapers') {
    if (actionId === 'corporate-merger') {
      const credit = env.creditEarnings(
        'cbd-skyscrapers',
        'Abuja Glass Financial Towers',
        'Corporate Merger & Dividend Payout',
        12000,
      );
      if (!credit.ok) return { ok: false, message: credit.message };
      env.addClout(40, 'CBD Corporate Merger');
      env.postGist({
        tag: 'WHIP',
        headline: '🏙️ Mega Corporate Merger Closed in Abuja CBD!',
        body: 'Financial Towers boardroom deal cleared ₦12,000 dividend payout (+40 ⭐ Clout).',
        cloutDelta: 40,
      });
      return { ok: true, message: '🏙️ Corporate Merger closed! +₦12,000 & +40 ⭐ Clout.' };
    }
  }

  if (venueId === 'cbd-vault') {
    if (actionId === 'vault-heist') {
      if (!env.hasEquippedWeapon()) {
        return {
          ok: false,
          message: '🔒 Vault Heist requires an equipped weapon from the Armory (Phone → Lifestyle / Armory).',
        };
      }
      const credit = env.creditEarnings(
        'cbd-vault',
        'Central Commercial Vault',
        'High-Stakes Vault Heist',
        30000,
      );
      if (!credit.ok) return { ok: false, message: credit.message };
      const heat = env.addHeat(40, 'Central Commercial Vault Heist');
      env.postGist({
        tag: 'CRIME',
        headline: '🚨 BREAKING: Central Commercial Vault Breached in CBD!',
        body: `Masked syndicate escaped with ₦30,000 in bullion! Street Heat surged to ${heat} 🔥.`,
      });
      return {
        ok: true,
        message: `💣 Vault Heist succeeded! +₦30,000 & +40 🔥 Street Heat (now ${heat}).`,
      };
    }
    if (actionId === 'bullion-escort') {
      const credit = env.creditEarnings(
        'cbd-vault',
        'Central Commercial Vault',
        'Armored Bullion Escort',
        18000,
      );
      if (!credit.ok) return { ok: false, message: credit.message };
      env.addClout(45, 'Armored Bullion Escort');
      return { ok: true, message: '🛡️ Armored Bullion Escort completed! +₦18,000 & +45 ⭐ Clout.' };
    }
  }

  return { ok: false, message: 'Action unavailable.' };
}
