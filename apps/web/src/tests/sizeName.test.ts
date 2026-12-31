import { afterEach, describe, expect, it } from "vitest";

import i18n from "../i18n";
import { optionText, optionValues, sizeName } from "../lib/options";

afterEach(() => void i18n.changeLanguage("en"));

describe("the name of a size", () => {
  it("is Nepali for an age in the Nepali shop", async () => {
    await i18n.changeLanguage("ne");
    expect(sizeName("1-2 years", i18n.t)).toBe("१–२ वर्ष");
    expect(sizeName("12-18 months", i18n.t)).toBe("१२–१८ महिना");
    expect(optionText({ size: "6-9 months" }, i18n.t)).toBe("साइज: ६–९ महिना");
    expect(optionValues({ size: "6-9 months" }, i18n.t)).toBe("६–९ महिना");
  });

  it("stays as it is in English, and for sizes that are the same everywhere", async () => {
    expect(sizeName("1-2 years", i18n.t)).toBe("1-2 years");
    await i18n.changeLanguage("ne");
    for (const size of ["EU 24", "XL", "32", "500 ml"]) expect(sizeName(size, i18n.t)).toBe(size);
  });
});
