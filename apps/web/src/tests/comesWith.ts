import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";

const IMPORT = /^(?:import|export)\s+(?!type\b)(?:[^"';]*?\sfrom\s+)?"([^"]+)"/gm;

/** Every file and package that comes along when the browser asks for `start`: what is imported
 * at the top of a file, and what that imports. `import()` is not followed. */
export function comesWith(start: string): string[] {
  const found = new Set<string>();
  const waiting = [start];
  while (waiting.length > 0) {
    const file = waiting.pop()!;
    if (found.has(file)) continue;
    found.add(file);
    if (!/\.tsx?$/.test(file)) continue;
    for (const [, name] of readFileSync(file, "utf8").matchAll(IMPORT)) {
      if (!name!.startsWith(".")) {
        found.add(name!);
        continue;
      }
      const path = join(dirname(file), name!);
      const real = [path, `${path}.ts`, `${path}.tsx`, `${path}/index.ts`].find(
        (p) => /\.\w+$/.test(p) && existsSync(p),
      );
      if (real) waiting.push(real);
    }
  }
  return [...found];
}
