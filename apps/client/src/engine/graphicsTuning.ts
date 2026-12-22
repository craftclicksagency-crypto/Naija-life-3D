/**
 * Graphics values that device test builds can change without a new build (measuring one change at a time on a real phone):
 * localStorage 'naija-life-3d.gfx-test' = {"antialias":false,"minDpr":0.75}. Release builds always use the given value.
 */
const testable = import.meta.env?.DEV || import.meta.env?.MODE === 'android-perf';
export function tuned<T extends number | boolean>(name: string, value: T): T {
  if (!testable || typeof localStorage === 'undefined') return value;
  try {
    const v = JSON.parse(localStorage.getItem('naija-life-3d.gfx-test') ?? '{}')[name];
    return typeof v === typeof value ? v : value;
  } catch { return value; }
}
