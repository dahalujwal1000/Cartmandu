/** Where a finger was (px) and when (ms). */
export type Sample = { x: number; at: number };

const RECENT_MS = 100;
const FLICK_PX = 20;
const FLICK_SPEED = 0.2; // px per ms

/** The path over the last moments, up to now. A finger held still leaves only `now`. */
export function recent(trail: Sample[], now: Sample): Sample[] {
  return [...trail.filter((sample) => now.at - sample.at <= RECENT_MS), now];
}

/** Whether letting go after `dx` turns to the neighbour: after a long drag or a quick flick, but
 * not when the finger was already on its way back. */
export function turns(dx: number, trail: Sample[], end: Sample, width: number): boolean {
  const from = recent(trail, end)[0] ?? end;
  const speed = (Math.sign(dx) * (end.x - from.x)) / Math.max(1, end.at - from.at);
  if (speed <= -FLICK_SPEED) return false;
  const far = Math.abs(dx) >= Math.min(64, width * 0.13);
  return far || (Math.abs(dx) >= FLICK_PX && speed >= FLICK_SPEED);
}
