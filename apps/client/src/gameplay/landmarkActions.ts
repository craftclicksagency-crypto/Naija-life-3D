import { armory } from './armory';
import { economy } from './demoEconomy';
import { government } from './government';
import { naijaBeats } from './naijaBeats';
import { COMPANIONS, romance } from './romance';
import {
  executeLandmarkActionWith,
  landmarkActionsFor,
  type LandmarkActionDef,
  type LandmarkActionResult,
  type LandmarkPhoneApp,
} from './landmarkActionsCore';

export type { LandmarkActionDef, LandmarkActionResult, LandmarkPhoneApp };
export { landmarkActionsFor };

export function executeLandmarkAction(venueId: string, actionId: string): LandmarkActionResult {
  return executeLandmarkActionWith(
    {
      tipCash: (amount, recipient) => {
        const r = economy.tipCash(amount, recipient);
        return r.ok ? { ok: true } : { ok: false, message: r.message };
      },
      payForService: (vendorId, vendorName, description, amount) => {
        const r = economy.payForService(vendorId, vendorName, description, amount);
        return r.ok ? { ok: true } : { ok: false, message: r.message };
      },
      creditEarnings: (sourceId, sourceName, description, amount) => {
        const r = economy.creditEarnings(sourceId, sourceName, description, amount);
        return r.ok ? { ok: true } : { ok: false, message: r.message };
      },
      addClout: (amount, reason) => economy.addClout(amount, reason),
      addHeat: (amount, reason) => economy.addHeat(amount, reason),
      postGist: (input) => economy.postGist(input),
      meetTopCompanion: () => {
        const vip = COMPANIONS[0];
        if (!vip) return { ok: false };
        const met = romance.meetCompanion(vip.id);
        return { ok: met.ok, companionName: vip.name };
      },
      spinTopTrack: () => {
        const top = naijaBeats.topTrack();
        if (!top) return { ok: false, message: 'No tracks on the NaijaBeats chart yet.' };
        naijaBeats.selectTrack(top.id);
        return { ok: true, title: top.title, artist: top.artist };
      },
      claimRoyalties: () => naijaBeats.claimRoyalties(),
      boostApproval: (delta) => government.boostApproval(delta),
      hasEquippedWeapon: () => armory.get().equippedWeapon != null,
    },
    venueId,
    actionId,
  );
}
