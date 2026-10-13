import type { BodyTypeId } from '@naija-life/shared';

/**
 * Likeness generation adapter. A real provider must run behind the backend (no secrets in
 * the browser), be free or self-hosted, and follow the deletion rules in
 * docs/character-and-clothing.md §2. Until one is connected, `unavailableProvider` is used
 * and the UI says generation is unavailable. Nothing here ever fakes a result.
 */

export type LikenessProviderStatus = { available: true; name: string } | { available: false; name: string; reason: string };

export type LikenessError = 'unavailable' | 'rejected_photo' | 'failed' | 'cancelled' | 'timeout';

export type LikenessResult =
  | { ok: true; avatarId: string; previewUrl?: string; glbUrl?: string }
  | { ok: false; error: LikenessError; message: string };

export interface LikenessProvider {
  id: string;
  status(): LikenessProviderStatus;
  generate(photo: File, bodyTypeId: BodyTypeId, signal?: AbortSignal): Promise<LikenessResult>;
  /** Deletes a generated avatar (and any provider-side copy of the source photo). */
  deleteAvatar(avatarId: string): Promise<{ ok: boolean; message?: string }>;
}

export const unavailableProvider: LikenessProvider = {
  id: 'none',
  status: () => ({ available: false, name: 'None', reason: 'Likeness generation is unavailable: no provider is connected.' }),
  generate: async () => ({ ok: false, error: 'unavailable', message: 'Likeness generation is unavailable: no provider is connected.' }),
  deleteAvatar: async () => ({ ok: true, message: 'Nothing to delete: no avatars have been generated.' }),
};

let active: LikenessProvider = unavailableProvider;

export const getLikenessProvider = () => active;

/** Wiring point for a future backend-backed provider. */
export function setLikenessProvider(provider: LikenessProvider) {
  active = provider;
}

/** Photo limits checked on the device before anything else happens. */
export const PHOTO_RULES = {
  types: ['image/jpeg', 'image/png', 'image/webp'],
  maxBytes: 10 * 1024 * 1024,
  minShortSide: 256,
};

export type PhotoCheck = { ok: true; width: number; height: number } | { ok: false; message: string };

/** Validates type, size and that the image decodes at a usable resolution. */
export async function checkPhoto(file: File): Promise<PhotoCheck> {
  if (!PHOTO_RULES.types.includes(file.type)) return { ok: false, message: 'Use a JPEG, PNG or WebP photo.' };
  if (file.size > PHOTO_RULES.maxBytes) return { ok: false, message: 'That photo is larger than 10 MB. Try a smaller one.' };
  if (file.size === 0) return { ok: false, message: 'That file is empty.' };
  try {
    const bitmap = await createImageBitmap(file);
    const { width, height } = bitmap;
    bitmap.close();
    if (Math.min(width, height) < PHOTO_RULES.minShortSide) {
      return { ok: false, message: `That photo is too small (${width}×${height}). Use one at least ${PHOTO_RULES.minShortSide} px on the short side.` };
    }
    return { ok: true, width, height };
  } catch {
    return { ok: false, message: "That photo couldn't be read. Try another one." };
  }
}
