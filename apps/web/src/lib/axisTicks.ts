const MAX_STEPS = 3;

/** Round steps (1, 2, 5, 10, 20…) for a graph's scale, from 0 to just above the highest value.
 *  Whole numbers only: it is for counts and paisa. */
export function axisTicks(high: number): number[] {
  const atLeast = Math.max(high / MAX_STEPS, 1);
  const power = 10 ** Math.floor(Math.log10(atLeast));
  const step = [1, 2, 5].map((n) => n * power).find((n) => n >= atLeast) ?? 10 * power;
  const steps = Math.max(1, Math.ceil(high / step));
  return Array.from({ length: steps + 1 }, (_, i) => i * step);
}
