import type { DeliveryJobState } from '@naija-life/shared';
import { PARCEL_DESK_POINT, communityCounter } from './communityPlan.ts';

/** Where the first job's next step is in New Dawn Community (world metres), if a step is open. */
export function communityJobPoint(state: DeliveryJobState | undefined): { x: number; z: number; indoors: boolean } | null {
  if (state === 'accepted') { const [x, z] = communityCounter(); return { x, z, indoors: true }; }
  return state === 'collected' ? { ...PARCEL_DESK_POINT, indoors: false } : null;
}
