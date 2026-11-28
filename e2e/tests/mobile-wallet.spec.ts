// The Solana Mobile Wallet Adapter entry in the /kedai and /timbang wallet picker (ADR 0040). Chrome on an Android
// phone (emulated in Chromium) gets the entry and its line in the page language; with no wallet app on the "phone" a
// tap ends in the picker's own "no wallet app answered" message. The project's own device (desktop Chrome, iPhone)
// gets no entry and never downloads the library. Needs only the web app: no validator, fixtures or test wallet.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { devices, type BrowserContextOptions, type Page } from "@playwright/test";
import { LANGS, text } from "../lib/env";
import { newContext } from "../lib/wallet";
import { deviceOptions, expect, test } from "../lib/test";

const ENTRY = "Mobile Wallet Adapter";
const ANDROID_DEVICE = "Pixel 7";

function androidOptions(): BrowserContextOptions {
  const android: BrowserContextOptions & { defaultBrowserType?: string } = { ...devices[ANDROID_DEVICE]! };
  delete android.defaultBrowserType;
  return android;
}

/** The Content-Security-Policy the live proxy sends (deploy/traefik.yaml.tmpl, no extra RPC hosts). */
function liveCsp(): string {
  const template = readFileSync(resolve(import.meta.dirname, "..", "..", "deploy", "traefik.yaml.tmpl"), "utf8");
  const csp = /contentSecurityPolicy: "([^"]+)"/.exec(template)?.[1];
  if (!csp) throw new Error("deploy/traefik.yaml.tmpl: no contentSecurityPolicy");
  return csp.replace("@CONNECT_SRC@", "");
}
// A custom element only the Mobile Wallet Adapter library defines: a script response containing it is the library.
const LIBRARY_MARK = "mobile-wallet-adapter-loading-spinner";

/** Collects the script responses of a page that contain the library. */
function watchLibrary(page: Page): string[] {
  const seen: string[] = [];
  page.on("response", async (res) => {
    if (res.request().resourceType() !== "script") return;
    const body = await res.text().catch(() => "");
    if (body.includes(LIBRARY_MARK)) seen.push(res.url());
  });
  return seen;
}

test("Android Chrome: the picker offers Mobile Wallet Adapter and explains a missing wallet app", async ({ browser, browserName, baseURL }) => {
  test.skip(browserName !== "chromium", "Android Chrome is emulated in Chromium");
  for (const lang of LANGS) {
    const { context } = await newContext(browser, { lang, baseURL: baseURL!, options: androidOptions() });
    const page = await context.newPage();
    const library = watchLibrary(page);
    for (const path of ["/kedai", "/timbang"]) {
      await page.goto(path);
      await expect(page.getByRole("button", { name: ENTRY })).toBeVisible();
      await expect(page.getByText(text(lang, "wallet.mobileHint"))).toBeVisible();
    }
    expect(library.length, "library downloaded on Android").toBeGreaterThan(0);
    // No wallet app answers the association intent here, so the library gives up and the picker says so.
    await page.getByRole("button", { name: ENTRY }).click();
    await expect(page.locator(".wallet-picker [role=alert]")).toHaveText(text(lang, "wallet.noApp"), { timeout: 30_000 });
    await context.close();
  }
});

test("desktop Chrome and iPhone: no Mobile Wallet Adapter entry and no library download", async ({ browser, baseURL }, info) => {
  const { context } = await newContext(browser, { lang: "en", baseURL: baseURL!, options: deviceOptions(info) });
  const page = await context.newPage();
  const library = watchLibrary(page);
  for (const path of ["/kedai", "/timbang"]) {
    await page.goto(path);
    await expect(page.getByText(text("en", "wallet.why"))).toBeVisible();
    await page.waitForLoadState("networkidle");
    await expect(page.getByRole("button", { name: ENTRY })).toHaveCount(0);
    await expect(page.getByText(text("en", "wallet.mobileHint"))).toHaveCount(0);
  }
  expect(library, "library downloaded off Android").toEqual([]);
  await context.close();
});

test("Android Chrome under the live CSP: the wallet app's socket and the local network prompt are not blocked", async ({ browser, browserName, baseURL }) => {
  test.skip(browserName !== "chromium", "Android Chrome is emulated in Chromium");
  const { context } = await newContext(browser, { lang: "en", baseURL: baseURL!, options: androidOptions() });
  const page = await context.newPage();
  await page.route("**/kedai", async (route) => {
    const response = await route.fetch();
    await route.fulfill({ response, headers: { ...response.headers(), "content-security-policy": liveCsp() } });
  });
  await page.goto("/kedai");
  await expect(page.getByRole("button", { name: ENTRY })).toBeVisible();
  // What the library opens once a wallet app answers: ws://localhost:<49152-65535>/solana-wallet, and http://localhost
  // to bring up Chrome's local network access prompt. Nothing listens here; only CSP violations count.
  const blocked = await page.evaluate(async () => {
    const seen: string[] = [];
    document.addEventListener("securitypolicyviolation", (e) => seen.push(`${e.effectiveDirective} ${e.blockedURI}`));
    new WebSocket("ws://localhost:51234/solana-wallet").addEventListener("error", () => undefined);
    await fetch("http://localhost").catch(() => undefined);
    await new Promise((r) => setTimeout(r, 1000));
    return seen;
  });
  expect(blocked).toEqual([]);
  await context.close();
});
