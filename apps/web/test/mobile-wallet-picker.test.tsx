// The wallet picker with the Mobile Wallet Adapter entry (ADR 0040): the Android line and the "no wallet app" message,
// in both languages.
import type { Wallet } from "@wallet-standard/base";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import en from "../../../locales/en.json";
import ms from "../../../locales/ms.json";
import { WalletPicker } from "../src/components/kedai/WalletPicker";
import { translator, type Lang } from "../src/lib/i18n";
import { MOBILE_WALLET_NAME } from "../src/lib/wallet/mobile";

const wallet = (name: string) => ({ name, icon: "data:image/svg+xml;base64,", chains: [], features: {}, accounts: [], version: "1.0.0" }) as unknown as Wallet;
const langs: [Lang, Record<string, string>][] = [
  ["en", en],
  ["ms", ms],
];
const html = (lang: Lang, wallets: Wallet[], failed: "connect" | "no_app" | null = null) =>
  renderToStaticMarkup(<WalletPicker t={translator(lang)} wallets={wallets} failed={failed} demoOpen onPick={() => undefined} />);
// React escapes quotes and apostrophes in text; compare against the escaped form.
const escaped = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#x27;");

describe("wallet picker on Android", () => {
  it("explains the Mobile Wallet Adapter entry only when it is listed", () => {
    for (const [lang, dict] of langs) {
      expect(html(lang, [wallet("Phantom"), wallet(MOBILE_WALLET_NAME)])).toContain(escaped(dict["wallet.mobileHint"]!));
      expect(html(lang, [wallet("Phantom")])).not.toContain(escaped(dict["wallet.mobileHint"]!));
      expect(html(lang, [])).not.toContain(escaped(dict["wallet.mobileHint"]!));
    }
  });

  it("says no wallet app answered, instead of the generic connect failure", () => {
    for (const [lang, dict] of langs) {
      const noApp = html(lang, [wallet(MOBILE_WALLET_NAME)], "no_app");
      expect(noApp).toContain(escaped(dict["wallet.noApp"]!));
      expect(noApp).not.toContain(escaped(dict["wallet.failed"]!));
      expect(html(lang, [wallet("Phantom")], "connect")).toContain(escaped(dict["wallet.failed"]!));
    }
  });
});
