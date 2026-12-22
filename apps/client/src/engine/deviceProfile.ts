/**
 * Device profile: decides once, before the first frame, whether this is a low-end phone (Galaxy S7 class).
 *
 * The low-end profile is separate from the Low/Medium/High graphics setting, which the player still controls. It changes
 * how things are drawn (cheaper shaders, lighter copies of the models, no blurred HUD panels), never what is in the world.
 * No other device is affected: desktops and newer phones render exactly as before.
 *
 * Kept free of three.js, so the title screen does not pull in the renderer.
 */
export type DeviceProfile = 'low' | 'full';

const KEY = 'naija-life-3d.device-profile';

/**
 * Pure rule (tests/geo/device-profile.test.ts). Only touch devices can be low-end: an unknown GPU falls back to the
 * memory and core count the browser reports.
 */
export function classifyDevice(d: { touch: boolean; gpu: string; memoryGB?: number; cores?: number }): DeviceProfile {
  if (!d.touch) return 'full';
  const gpu = d.gpu.toLowerCase();
  // Midgard (Mali-T...), Utgard (Mali-4xx) and the small Bifrost/Valhall parts. The Exynos S7 is a Mali-T880.
  if (/mali-(t\d|4\d\d|g3\d|g5[127]\b)/.test(gpu)) return 'low';
  const adreno = /adreno[^0-9]*(\d{3})/.exec(gpu);
  if (adreno) {
    const n = Number(adreno[1]);
    // The Snapdragon S7 is an Adreno 530. 61x is the budget line of the 6xx series.
    if (n < 600 || (n >= 600 && n < 620)) return 'low';
    return 'full';
  }
  if (/powervr|videocore|vivante/.test(gpu)) return 'low';
  if (d.memoryGB !== undefined && d.memoryGB <= 3) return 'low';
  return d.cores !== undefined && d.cores <= 4 && (d.memoryGB ?? 4) <= 4 ? 'low' : 'full';
}

/** The GPU's name, from a throwaway context that is released at once. */
function readGpu(): string {
  try {
    const c = document.createElement('canvas');
    c.width = c.height = 1;
    const gl = c.getContext('webgl');
    if (!gl) return '';
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const name = String(gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER) ?? '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return name;
  } catch { return ''; }
}

function forced(): DeviceProfile | null {
  try {
    const q = new URLSearchParams(window.location.search).get('deviceProfile');
    const v = q ?? localStorage.getItem(KEY);
    return v === 'low' || v === 'full' ? v : null;
  } catch { return null; }
}

const browser = typeof window !== 'undefined' && typeof document !== 'undefined';
export const gpuName = browser ? readGpu() : '';
const override = browser ? forced() : null;
export const deviceProfile: DeviceProfile = !browser ? 'full' : override ?? classifyDevice({
  touch: window.matchMedia('(pointer: coarse)').matches,
  gpu: gpuName,
  memoryGB: (navigator as Navigator & { deviceMemory?: number }).deviceMemory,
  cores: navigator.hardwareConcurrency,
});
export const deviceProfileForced = override !== null;
export const lowEnd = deviceProfile === 'low';

/** Chooses the profile for the next start (device test builds); null goes back to detection. */
export function forceDeviceProfile(p: DeviceProfile | null) {
  try { if (p) localStorage.setItem(KEY, p); else localStorage.removeItem(KEY); } catch { /* private mode */ }
}

if (browser && lowEnd) document.documentElement.classList.add('low-end');
