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
  /** A cash tip handed over to one person (never thrown: spraying naira is an offence under the CBN Act s.21). */
  tipCash: (amount: number, recipient: { id: string; name: string; phrase: string }) => { ok: true } | { ok: false; message: string };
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
          id: 'tip-dj',
          label: '🤝 Tip the DJ (₦1,000 → +20 ⭐ Clout)',
          description: 'Hand the VIP Lounge DJ a ₦1,000 tip for keeping the dancefloor full.',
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
    case 'w2-towers':
      return [
        {
          id: 'corporate-merger',
          label: '🏙️ Execute Corporate Merger / Dividend Payout (+₦12,000, +40 ⭐ Clout)',
          description: 'Close a boardroom deal at Harmattan Towers.',
        },
      ];
    case 'w2-vault':
      return [
        // The Vault Heist was removed (owner decision, 15 Dec 2026): no robbery pays.
        {
          id: 'bullion-escort',
          label: '🛡️ Armored Bullion Escort (+₦18,000, +45 ⭐ Clout)',
          description: 'Run a high-security bullion transfer.',
        },
      ];
    default:
      return [];
  }
}

const VIP_LOUNGE_DJ = { id: 'w2-nightclub-dj', name: 'VIP Lounge DJ', phrase: 'the VIP Lounge DJ' };

export function executeLandmarkActionWith(env: LandmarkEnv, venueId: string, actionId: string): LandmarkActionResult {
  if (venueId === 'w2-nightclub') {
    if (actionId === 'tip-dj') {
      const r = env.tipCash(1000, VIP_LOUNGE_DJ);
      if (!r.ok) return { ok: false, message: r.message };
      env.addClout(5, 'VIP Lounge DJ tip bonus');
      return { ok: true, message: '🤝 You tipped the VIP Lounge DJ ₦1,000! +20 ⭐ Clout.' };
    }
    if (actionId === 'vip-table') {
      const pay = env.payForService(
        'w2-nightclub',
        'Wuse II VIP Lounge',
        'VIP Champagne Table',
        5000,
      );
      if (!pay.ok) return { ok: false, message: pay.message };
      env.addClout(45, 'VIP Lounge Champagne Table');
      const met = env.meetTopCompanion();
      env.postGist({
        tag: 'CLOUT',
        headline: '🥂 VIP Champagne Popping at the Wuse II VIP Lounge!',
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

  if (venueId === 'w2-towers') {
    if (actionId === 'corporate-merger') {
      const credit = env.creditEarnings(
        'w2-towers',
        'Harmattan Towers',
        'Corporate Merger & Dividend Payout',
        12000,
      );
      if (!credit.ok) return { ok: false, message: credit.message };
      env.addClout(40, 'Harmattan Towers Corporate Merger');
      env.postGist({
        tag: 'WHIP',
        headline: '🏙️ Mega Corporate Merger Closed at Harmattan Towers!',
        body: 'Harmattan Towers boardroom deal cleared ₦12,000 dividend payout (+40 ⭐ Clout).',
        cloutDelta: 40,
      });
      return { ok: true, message: '🏙️ Corporate Merger closed! +₦12,000 & +40 ⭐ Clout.' };
    }
  }

  if (venueId === 'w2-vault') {
    if (actionId === 'bullion-escort') {
      const credit = env.creditEarnings(
        'w2-vault',
        'Irongate Bullion Vault',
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
