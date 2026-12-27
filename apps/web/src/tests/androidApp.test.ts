import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

import { describe, expect, it } from "vitest";

/** The Android app (apps/android, ADR 0051) opens links to the shop by itself only if the shop names
 * exactly this app and its signing key. One wrong character, and they open in the browser. */
const WEB = resolve(__dirname, "../..");
const LINKS = resolve(WEB, "public/.well-known/assetlinks.json");
const GRADLE = readFileSync(resolve(WEB, "../android/app/build.gradle.kts"), "utf8");
const said = (name: string) => new RegExp(`${name} = "([^"]+)"`).exec(GRADLE)?.[1];

describe("the proof that the app and the shop belong together", () => {
  const links = JSON.parse(readFileSync(LINKS, "utf8")) as {
    relation: string[];
    target: { namespace: string; package_name: string; sha256_cert_fingerprints: string[] };
  }[];

  it("names one app: the one that apps/android builds, with its release key", () => {
    expect(links).toHaveLength(1);
    expect(links[0]!.relation).toEqual(["delegate_permission/common.handle_all_urls"]);
    expect(links[0]!.target.namespace).toBe("android_app");
    expect(links[0]!.target.package_name).toBe(said("applicationId"));
    expect(links[0]!.target.sha256_cert_fingerprints).toEqual([said("releaseFingerprint")]);
    expect(said("releaseFingerprint")).toMatch(/^([0-9A-F]{2}:){31}[0-9A-F]{2}$/);
  });

  it("leads the app to a safe address without a slash or path at its end", () => {
    expect(said("shop")).toMatch(/^https:\/\/[a-z0-9.-]+$/);
  });

  it("keeps the key and its password out of the project", () => {
    for (const secret of [
      "signing.properties",
      "release.p12",
      "release.jks",
      "google-services.json",
    ]) {
      expect(existsSync(resolve(WEB, "../android", secret))).toBe(false);
      expect(existsSync(resolve(WEB, "../android/app", secret))).toBe(false);
    }
  });
});

describe("what app and website look like", () => {
  it("has the same colours", () => {
    const theme = resolve(WEB, "../android/app/src/main/kotlin/com/cartmandu/shop/ui/theme");
    const app = readFileSync(resolve(theme, "Colours.kt"), "utf8").matchAll(/0xFF([0-9A-F]{6})/g);
    const website = readFileSync(resolve(WEB, "src/styles/index.css"), "utf8").toLowerCase();
    const strange = [...app]
      .map((c) => `#${c[1]!.toLowerCase()}`)
      .filter((c) => !website.includes(c));
    expect(strange).toEqual([]);
  });
});
