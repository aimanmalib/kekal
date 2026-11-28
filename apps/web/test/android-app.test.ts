// The Android app (apps/android, a Trusted Web Activity of the site, ADR 0040): the Digital Asset Links statement, and
// the Bubblewrap project file agreeing with config/app.json and the web manifest.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import app from "../../../config/app.json";
import { assetLinks } from "../src/lib/android";
import { translator } from "../src/lib/i18n";
import { manifestIconPath } from "../src/lib/site";

const root = new URL("../../../", import.meta.url);
const twa = JSON.parse(readFileSync(new URL("apps/android/twa-manifest.json", root), "utf8")) as {
  packageId: string;
  host: string;
  name: string;
  launcherName: string;
  startUrl: string;
  themeColor: string;
  backgroundColor: string;
  iconUrl: string;
  maskableIconUrl: string;
  webManifestUrl: string;
  signingKey: { path: string; alias: string };
  fingerprints: { name?: string; value: string }[];
};

describe("Digital Asset Links", () => {
  it("states the configured app and certificates", () => {
    const [statement, ...rest] = assetLinks();
    expect(rest).toEqual([]);
    expect(statement).toEqual({
      relation: ["delegate_permission/common.handle_all_urls"],
      target: { namespace: "android_app", package_name: app.web.android.packageName, sha256_cert_fingerprints: app.web.android.sha256CertFingerprints },
    });
  });

  it("serves no statement without a fingerprint, and refuses a malformed one", () => {
    expect(assetLinks({ packageName: "x.y", sha256CertFingerprints: [] })).toEqual([]);
    expect(() => assetLinks({ packageName: "x.y", sha256CertFingerprints: ["AB:CD"] })).toThrow(/fingerprint/);
  });
});

describe("Bubblewrap project (apps/android/twa-manifest.json)", () => {
  const site = new URL(app.web.site.url);

  it("is the configured package, signed by a configured certificate", () => {
    expect(twa.packageId).toBe(app.web.android.packageName);
    expect(twa.fingerprints.map((f) => f.value)).toEqual(app.web.android.sha256CertFingerprints);
  });

  it("opens the public site with the web manifest's start page, colours and icons", () => {
    expect(twa.host).toBe(site.host);
    expect(twa.startUrl).toBe(app.web.site.manifest.startUrl);
    expect(twa.themeColor.toLowerCase()).toBe(app.web.site.themeColor);
    expect(twa.backgroundColor.toLowerCase()).toBe(app.web.site.themeColor);
    expect(twa.webManifestUrl).toBe(new URL("/manifest.webmanifest", site).href);
    const icons = app.web.site.manifest.icons;
    expect(twa.iconUrl).toBe(new URL(manifestIconPath(icons.find((i) => i.purpose === "any" && i.size === 512)!), site).href);
    expect(twa.maskableIconUrl).toBe(new URL(manifestIconPath(icons.find((i) => i.purpose === "maskable")!), site).href);
    expect(twa.name).toBe(translator("en")("app.name"));
    expect(twa.launcherName).toBe(translator("en")("app.name"));
  });

  it("keeps the signing key outside the repository (no absolute path, nothing that names a home folder)", () => {
    expect(twa.signingKey.path.startsWith("/")).toBe(false);
    expect(JSON.stringify(twa)).not.toMatch(/\/home\/|~\//);
  });
});
