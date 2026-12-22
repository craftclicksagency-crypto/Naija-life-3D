import type { DeliveryJobState } from '@naija-life/shared';

/**
 * The "next step" card at the top of the phone's Today page: the player's place in Hustler chapter 1
 * (Mama Chidi's parcel run, first salary, first ride into Wuse II), read from the real job state.
 * Pure, so the story order is tested (tests/geo/phone-next-step.test.ts).
 */
export interface NextStep {
  /** Small caps line above the title. */
  kicker: string;
  title: string;
  body: string;
  /** The phone app the button opens. */
  app: 'jobs' | 'rides' | 'locations';
  action: string;
  /** Icon shown on the card (emoji, our own art direction). */
  icon: string;
}

const naira = (n: number) => `₦${n.toLocaleString('en-NG')}`;

/** `districtId`: where the player is; 'new-dawn' in New Dawn Community, where a new player starts. */
export function nextStep(job: DeliveryJobState, wage: number, districtId: string): NextStep {
  switch (job) {
    case 'accepted':
      return { kicker: 'Next step', title: 'Collect the parcel', body: "Mama Chidi has it at her counter, inside the shop.", app: 'jobs', action: 'Open Jobs', icon: '📦' };
    case 'collected':
      return { kicker: 'Next step', title: 'Deliver the parcel', body: districtId === 'new-dawn' ? 'Carry it down the main street to the parcel desk.' : 'Carry it across the road to the courier desk in the plaza arcade.', app: 'jobs', action: 'Open Jobs', icon: '🚶' };
    case 'delivered':
      return districtId === 'wuse-2'
        ? { kicker: 'You made it', title: 'Welcome to Wuse II', body: 'Find your way around the district and spend your first pay.', app: 'locations', action: 'Open Locations', icon: '🏙️' }
        : { kicker: 'First salary in', title: `${naira(wage)} earned`, body: 'Next: take your first ride into Wuse II.', app: 'rides', action: 'Open Rides', icon: '🚖' };
    case 'cancelled':
    case 'available':
    default:
      return { kicker: 'Your first step', title: 'Earn your first naira', body: `Mama Chidi needs a parcel runner. ${naira(wage)}, paid the same day.`, app: 'jobs', action: 'Open Jobs', icon: '💼' };
  }
}
