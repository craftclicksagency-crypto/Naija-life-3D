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
