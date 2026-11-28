// Solana Mobile Wallet Adapter (MWA, ADR 0040). On an Android phone the wallet picker gains a "Mobile Wallet Adapter"
// entry that opens a wallet app on the same phone (the Seed Vault Wallet on a Seeker, Phantom, Solflare) to connect and
// sign. The library is loaded only in an Android browser on a secure page, so desktop and iOS browsers never download it;
// inside an in-app WebView the library itself declines to register (its local connection fails there).

/** The name the MWA wallet registers under: the library's SolanaMobileWalletAdapterWalletName (a test checks). */
export const MOBILE_WALLET_NAME = "Mobile Wallet Adapter";

/** What a wallet app shows when it asks the shop owner to connect: app name, site origin, icon path relative to it. */
export interface MobileWalletIdentity {
  name: string;
  uri: string;
  icon: string;
}

/** True where MWA can reach a wallet app on the same device: an Android browser on a secure (https or localhost) page. */
export function mobileWalletPossible(userAgent: string, secureContext: boolean): boolean {
  return secureContext && /android/i.test(userAgent);
}

let registering: Promise<void> | null = null;

/** Registers the MWA wallet once per page load (later calls share the first). Does nothing off Android. */
export function registerMobileWallet(identity: MobileWalletIdentity, chain: string): Promise<void> {
  if (registering) return registering;
  if (typeof window === "undefined" || !mobileWalletPossible(navigator.userAgent, window.isSecureContext)) return Promise.resolve();
  registering = import("@solana-mobile/wallet-standard-mobile").then(
    (mwa) => {
      mwa.registerMwa({
        appIdentity: identity,
        authorizationCache: mwa.createDefaultAuthorizationCache(),
        chains: [chain as `${string}:${string}`],
        chainSelector: mwa.createDefaultChainSelector(),
        // No library dialog: the picker says "no wallet app answered" in the visitor's language (walletAppMissing).
        onWalletNotFound: async () => undefined,
      });
    },
    () => {
      // The chunk did not load (offline, deploy in between): allow a later page render to try again.
      registering = null;
    },
  );
  return registering;
}

/** True when a connect or sign error says no wallet app on the phone answered (MWA ERROR_WALLET_NOT_FOUND, possibly as a cause). */
export function walletAppMissing(e: unknown): boolean {
  let cur: unknown = e;
  for (let depth = 0; cur && typeof cur === "object" && depth < 5; depth++) {
    if ((cur as { code?: unknown }).code === "ERROR_WALLET_NOT_FOUND") return true;
    cur = (cur as { cause?: unknown }).cause;
  }
  return false;
}
