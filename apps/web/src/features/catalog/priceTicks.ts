/** The axis spans at least this share of the price, so a 1% change never looks like a crash. */
const MIN_SPAN = 0.3;
const PAISA_PER_RUPEE = 100;

/** Round amounts in rising order, in paisa: Rs. 1, 2, 3, 4, 5, 10, 20, 30, 40, 50, 100, … */
const roundStep = (n: number) => ((n % 5) + 1) * 10 ** Math.floor(n / 5) * PAISA_PER_RUPEE;

/** Bottom, middle and top of the price axis: round rupee amounts (in paisa) around the prices. */
export function priceTicks(prices: number[]): [number, number, number] {
  const low = Math.min(...prices);
  const high = Math.max(...prices);
  const margin = Math.max(0, high * MIN_SPAN - (high - low)) / 2;

  const ticks = (step: number): [number, number, number] => {
    const bottom = Math.floor((low - margin) / step) * step;
    return [bottom, bottom + step, bottom + 2 * step];
  };
  // The smallest round step that fits. A missing price (NaN) fails the test and ends the loop.
  let n = 0;
  while (ticks(roundStep(n))[2] < high + margin) n += 1;
  return ticks(roundStep(n));
}
