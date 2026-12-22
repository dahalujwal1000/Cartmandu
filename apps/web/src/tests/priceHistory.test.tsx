import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { PriceHistoryChart } from "../features/catalog/PriceHistoryChart";
import { priceTicks } from "../features/catalog/priceTicks";

const paisa = (rupees: number[]) => rupees.map((amount) => amount * 100);

/** How much of the axis height a move between two prices (in rupees) takes up. */
function shareOfAxis(from: number, to: number) {
  const [bottom, , top] = priceTicks(paisa([from, to]));
  return Math.abs(from - to) / ((top - bottom) / 100);
}

describe("price history axis", () => {
  it("draws a 1% change as a small step", () => {
    expect(shareOfAxis(739, 730)).toBeLessThan(0.05);
  });

  it("still shows a real discount clearly", () => {
    expect(shareOfAxis(4540, 3830)).toBeGreaterThan(0.25);
    expect(shareOfAxis(1000, 400)).toBeGreaterThan(0.5);
  });

  it.each([
    { prices: [739, 730], ticks: [600, 800, 1000] },
    { prices: [4540, 3830], ticks: [3000, 4000, 5000] },
    { prices: [1000, 400], ticks: [400, 800, 1200] },
    { prices: [117510], ticks: [90000, 120000, 150000] },
    { prices: [3], ticks: [2, 3, 4] },
  ])("puts round amounts around $prices", ({ prices, ticks }) => {
    expect(priceTicks(paisa(prices))).toEqual(paisa(ticks));
  });

  // A search for the next round step that never ends would freeze the shopper's tab.
  it("returns even when a price is missing", () => {
    expect(priceTicks([])).toHaveLength(3);
    expect(priceTicks([NaN])).toHaveLength(3);
  });
});

describe("price history chart", () => {
  it("labels its price axis and its first and last day", () => {
    render(
      <PriceHistoryChart
        points={[
          { day: "2026-11-23", price_paisa: 73900 },
          { day: "2026-12-08", price_paisa: 73000 },
          { day: "2026-12-22", price_paisa: 73000 },
        ]}
      />,
    );

    for (const label of ["Rs. 600", "Rs. 800", "Rs. 1,000", "Mon 23 Nov", "Tue 22 Dec"]) {
      expect(screen.getByText(label)).toBeInTheDocument();
    }
  });

  it("shows one date when there is only one day of prices", () => {
    render(<PriceHistoryChart points={[{ day: "2026-12-22", price_paisa: 73000 }]} />);

    expect(screen.getAllByText("Tue 22 Dec")).toHaveLength(1);
  });

  it("draws nothing without prices", () => {
    const { container } = render(<PriceHistoryChart points={[]} />);

    expect(container).toBeEmptyDOMElement();
  });
});
