import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { ChipRow } from "../components/ChipRow";

/** jsdom has no layout: a row of `wide` px on a screen of 360. */
function rowOf(wide: number) {
  vi.spyOn(Element.prototype, "clientWidth", "get").mockReturnValue(360);
  vi.spyOn(Element.prototype, "scrollWidth", "get").mockReturnValue(wide);
  const { container } = render(
    <ChipRow>
      <li>Baby Clothes</li>
      <li>Footwear</li>
    </ChipRow>,
  );
  const list = screen.getByRole("list");
  const arrow = (side: string) => container.querySelector(`[data-side=${side}] button`);
  return { list, arrow };
}

afterEach(() => vi.restoreAllMocks());

describe("a row of chips", () => {
  it("has an arrow where more of them are hidden", () => {
    const { list, arrow } = rowOf(600);
    expect(arrow("after")).not.toBeNull();
    expect(arrow("before")).toBeNull();

    list.scrollLeft = 240;
    fireEvent.scroll(list);
    expect(arrow("after")).toBeNull();
    expect(arrow("before")).not.toBeNull();
  });

  it("moves on by most of what can be seen", () => {
    const { list, arrow } = rowOf(900);
    const scrollBy = vi.fn();
    list.scrollBy = scrollBy;
    fireEvent.click(arrow("after")!);
    expect(scrollBy).toHaveBeenCalledWith({ left: 252 });
  });

  it("has none when all chips fit", () => {
    const { arrow } = rowOf(360);
    expect(arrow("after")).toBeNull();
    expect(arrow("before")).toBeNull();
  });

  it("keeps the arrows away from the keyboard and screen readers, who reach every chip", () => {
    const { arrow } = rowOf(600);
    expect(arrow("after")).toHaveAttribute("tabindex", "-1");
    expect(screen.queryByRole("button")).toBeNull();
  });
});
