// Solana Mobile Wallet Adapter on the shop side (ADR 0040): where the entry is offered, how a missing wallet app is
// recognised, and how a wallet that can only sign and send pays for a /kedai or /timbang transaction.
import { readFileSync } from "node:fs";
import { SolanaMobileWalletAdapterWalletName } from "@solana-mobile/wallet-standard-mobile";
import { base58 as sdkBase58 } from "@kekal/sdk";
import { Keypair, SystemProgram } from "@solana/web3.js";
import { getWallets } from "@wallet-standard/app";
import type { Wallet, WalletAccount } from "@wallet-standard/base";
import { afterEach, describe, expect, it, vi } from "vitest";
import app from "../../../config/app.json";
import { MOBILE_WALLET_NAME, mobileWalletPossible, registerMobileWallet, walletAppMissing } from "../src/lib/wallet/mobile";
import { base58, sendWithWallet, usableWallets } from "../src/lib/wallet/standard";
import { mobileWalletSettings } from "../src/lib/shop/settings";

// User agents as the browsers send them (Playwright's device list and a Seeker-class Android phone).
const UA = {
  androidChrome:
    "Mozilla/5.0 (Linux; Android 15; Seeker) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Mobile Safari/537.36",
  iphone:
    "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1",
  desktopChrome: "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Safari/537.36",
};

describe("Mobile Wallet Adapter entry", () => {
  it("uses the wallet name the library registers", () => {
    expect(MOBILE_WALLET_NAME).toBe(SolanaMobileWalletAdapterWalletName);
  });

  it("is offered only in an Android browser on a secure page", () => {
    expect(mobileWalletPossible(UA.androidChrome, true)).toBe(true);
    expect(mobileWalletPossible(UA.androidChrome, false)).toBe(false);
    expect(mobileWalletPossible(UA.iphone, true)).toBe(false);
    expect(mobileWalletPossible(UA.desktopChrome, true)).toBe(false);
  });

  it("does not load the library outside a browser", async () => {
    await expect(registerMobileWallet({ name: "Kekal", uri: "https://example.org", icon: "icons/icon-192.png" }, "solana:devnet")).resolves.toBeUndefined();
    expect(getWallets().get().some((w) => w.name === MOBILE_WALLET_NAME)).toBe(false);
  });

  it("recognises 'no wallet app answered' through wrapped causes only", () => {
    const notFound = Object.assign(new Error("Found no installed wallet"), { code: "ERROR_WALLET_NOT_FOUND" });
    expect(walletAppMissing(notFound)).toBe(true);
    expect(walletAppMissing(new Error("x", { cause: new Error("y", { cause: notFound }) }))).toBe(true);
    expect(walletAppMissing(Object.assign(new Error("declined"), { code: "ERROR_AUTHORIZATION_FAILED" }))).toBe(false);
    expect(walletAppMissing(new Error("plain"))).toBe(false);
    expect(walletAppMissing(null)).toBe(false);
    expect(walletAppMissing("ERROR_WALLET_NOT_FOUND")).toBe(false);
  });

  it("the live site's CSP lets the page reach the wallet app's socket on the phone", () => {
    const template = readFileSync(new URL("../../../deploy/traefik.yaml.tmpl", import.meta.url), "utf8");
    const csp = /contentSecurityPolicy: "([^"]+)"/.exec(template)?.[1] ?? "";
    const connect = csp
      .split(";")
      .map((d) => d.trim().split(/\s+/))
      .find((d) => d[0] === "connect-src");
    if (app.web.mobileWallet.enabled) expect(connect).toEqual(expect.arrayContaining(["ws://localhost:*", "http://localhost"]));
  });

  it("identifies the site by its public origin and an icon that exists", () => {
    expect(mobileWalletSettings({})).toEqual(
      app.web.mobileWallet.enabled ? { uri: new URL(app.web.site.url).origin, icon: app.web.mobileWallet.identityIcon } : null,
    );
    expect(mobileWalletSettings({ KEKAL_SITE_URL: "http://localhost:3311/" })?.uri).toBe("http://localhost:3311");
    const listed = app.web.site.manifest.icons.map((i) => `icons/${i.purpose === "maskable" ? "maskable" : "icon"}-${i.size}.png`);
    expect(listed).toContain(app.web.mobileWallet.identityIcon);
  });
});

describe("base58", () => {
  it("matches the key encoder and the SDK encoder, leading zeros included", () => {
    for (let i = 0; i < 20; i++) {
      const key = Keypair.generate().publicKey;
      expect(base58(key.toBytes())).toBe(key.toBase58());
    }
    const sig = Uint8Array.from({ length: 64 }, (_, i) => (i * 37 + 11) % 256);
    expect(base58(sig)).toBe(sdkBase58.encode(sig));
    const padded = Uint8Array.from([0, 0, ...sig.slice(2)]);
    expect(base58(padded)).toBe(sdkBase58.encode(padded));
    expect(base58(new Uint8Array(3))).toBe("111");
  });
});

describe("sending through a wallet", () => {
  const chain = "solana:devnet";
  const payer = Keypair.generate();
  const account: WalletAccount = { address: payer.publicKey.toBase58(), publicKey: payer.publicKey.toBytes(), chains: [chain], features: [] };
  const ixs = [SystemProgram.transfer({ fromPubkey: payer.publicKey, toPubkey: Keypair.generate().publicKey, lamports: 1 })];
  const opts = { chain, pollMs: 1, timeoutMs: 1000 };
  const calls: string[] = [];

  function stubNetwork(submitted?: string) {
    calls.length = 0;
    vi.stubGlobal("fetch", async (url: string, init: { body: string }) => {
      calls.push(url === "/api/rpc" ? (JSON.parse(init.body) as { method: string }).method : url);
      if (url === "/api/submit") return Response.json({ signature: submitted });
      const method = (JSON.parse(init.body) as { method: string }).method;
      if (method === "getLatestBlockhash") return Response.json({ result: { value: { blockhash: Keypair.generate().publicKey.toBase58() } } });
      return Response.json({ result: { value: [{ err: null, confirmationStatus: "confirmed" }] } });
    });
  }
  afterEach(() => vi.unstubAllGlobals());

  const base = (features: Record<string, unknown>): Wallet =>
    ({ version: "1.0.0", name: "Fake", icon: "data:image/svg+xml;base64,", chains: [chain], accounts: [account], features }) as unknown as Wallet;

  it("a sign-and-send-only wallet broadcasts itself; the page only waits for the confirmation", async () => {
    stubNetwork();
    const signature = Uint8Array.from({ length: 64 }, (_, i) => 255 - i);
    const signAndSendTransaction = vi.fn(async () => [{ signature }]);
    const wallet = base({ "solana:signAndSendTransaction": { version: "1.0.0", signAndSendTransaction } });
    await expect(sendWithWallet(wallet, account, ixs, opts)).resolves.toBe(base58(signature));
    expect(signAndSendTransaction).toHaveBeenCalledWith(expect.objectContaining({ account, chain }));
    expect(calls).toEqual(["getLatestBlockhash", "getSignatureStatuses"]);
  });

  it("a wallet that can sign keeps the server broadcast, even when it could also send", async () => {
    stubNetwork("SubmittedSig");
    const signTransaction = vi.fn(async ({ transaction }: { transaction: Uint8Array }) => [{ signedTransaction: transaction }]);
    const signAndSendTransaction = vi.fn();
    const wallet = base({
      "solana:signTransaction": { version: "1.0.0", signTransaction },
      "solana:signAndSendTransaction": { version: "1.0.0", signAndSendTransaction },
    });
    await expect(sendWithWallet(wallet, account, ixs, opts)).resolves.toBe("SubmittedSig");
    expect(signAndSendTransaction).not.toHaveBeenCalled();
    expect(calls).toEqual(["getLatestBlockhash", "/api/submit", "getSignatureStatuses"]);
  });

  it("a refused sign-and-send is reported as declined", async () => {
    stubNetwork();
    const wallet = base({ "solana:signAndSendTransaction": { version: "1.0.0", signAndSendTransaction: async () => Promise.reject(new Error("no")) } });
    await expect(sendWithWallet(wallet, account, ixs, opts)).rejects.toMatchObject({ code: "wallet_declined" });
  });

  it("the picker lists wallets that can sign or sign and send on the cluster chain", () => {
    const connect = { "standard:connect": { version: "1.0.0", connect: async () => ({ accounts: [account] }) } };
    const named = (name: string, features: Record<string, unknown>, chains = [chain]) => ({ ...base({ ...connect, ...features }), name, chains }) as Wallet;
    getWallets().register(
      named("Signs", { "solana:signTransaction": {} }),
      named("Sends", { "solana:signAndSendTransaction": {} }),
      named("Messages only", { "solana:signMessage": {} }),
      named("Mainnet only", { "solana:signTransaction": {} }, ["solana:mainnet"]),
    );
    expect(usableWallets(chain).map((w) => w.name)).toEqual(["Signs", "Sends"]);
  });
});
