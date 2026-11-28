// The web app manifest (/manifest.webmanifest, ADR 0040): names from the locale files, the page colour, and PNG icons
// that exist in apps/web/public at the size they claim.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import app from "../../../config/app.json";
import { translator } from "../src/lib/i18n";
import { manifestIconPath, webManifest } from "../src/lib/site";

const root = new URL("../../../", import.meta.url);

/** Width and height from a PNG's IHDR chunk. */
function pngSize(file: URL): [number, number] {
  const b = readFileSync(file);
  expect(b.subarray(1, 4).toString()).toBe("PNG");
  return [b.readUInt32BE(16), b.readUInt32BE(20)];
}

describe("web manifest", () => {
  const t = translator("en");
  const m = webManifest(t, "en");

  it("names the app from the locale files and uses the page colour", () => {
    expect(m.short_name).toBe(t("app.name"));
    expect(m.name).toBe(t("meta.title"));
    expect(m.theme_color).toBe(app.web.site.themeColor);
    expect(m.background_color).toBe(app.web.site.themeColor);
    expect(m.display).toBe("standalone");
    expect(m.start_url).toBe(app.web.site.manifest.startUrl);
  });

  it("lists PNG icons that exist at their stated size, with a 512 px maskable one", () => {
    expect(m.icons?.length).toBe(app.web.site.manifest.icons.length);
    for (const icon of app.web.site.manifest.icons) {
      expect(pngSize(new URL(`apps/web/public${manifestIconPath(icon)}`, root)), manifestIconPath(icon)).toEqual([icon.size, icon.size]);
    }
    expect(m.icons).toContainEqual(expect.objectContaining({ sizes: "512x512", purpose: "maskable" }));
    expect(m.icons).toContainEqual(expect.objectContaining({ sizes: "192x192", purpose: "any" }));
  });
});
