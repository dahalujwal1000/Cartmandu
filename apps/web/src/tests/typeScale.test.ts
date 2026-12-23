import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

/** DESIGN.md, Typography: nine sizes, all named in styles/index.css. */

const SRC = join(process.cwd(), "src");
const files = readdirSync(SRC, { recursive: true, encoding: "utf8" })
  .filter((file) => /\.(tsx|css)$/.test(file) && !file.startsWith("tests"))
  .map((file) => ({ file, text: readFileSync(join(SRC, file), "utf8") }));

describe("text sizes", () => {
  it("come from the scale, never from a number in a class", () => {
    const own = files.flatMap(({ file, text }) =>
      [...text.matchAll(/text-\[[\d.]+(?:rem|px|em)\]/g)].map((match) => `${file}: ${match[0]}`),
    );
    expect(own).toEqual([]);
  });
});
