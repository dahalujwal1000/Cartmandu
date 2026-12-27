import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

import { describe, expect, it } from "vitest";

/** The Android app (apps/android, ADR 0049) shows the live shop without an address bar only if the
 * shop names exactly this app and its signing key. One wrong character, and the bar is back. */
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
    for (const secret of ["signing.properties", "release.p12", "release.jks"]) {
      expect(existsSync(resolve(WEB, "../android", secret))).toBe(false);
      expect(existsSync(resolve(WEB, "../android/app", secret))).toBe(false);
    }
  });
});
