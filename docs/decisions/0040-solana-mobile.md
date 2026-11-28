# 0040. Solana Mobile: Mobile Wallet Adapter on the shop side, and the site as an Android app

Date: 2026-11-29 · Status: accepted

## Context

Buyers need no wallet. Shops and arbiters sign with their own wallet through the Wallet Standard (`/kedai`,
`/timbang`), which finds browser-extension wallets. A phone has no extensions: on Android, wallet apps (the Seed Vault
Wallet on a Seeker, Phantom, Solflare) are reached through Solana Mobile's Mobile Wallet Adapter (MWA) protocol, so a
shop owner opening `/kedai` in Chrome on an Android phone was told that no wallet was found.

The hackathon's "Best Seeker Mobile App" track (Solana Mobile) asks for a mobile app. ADR 0034 enters a partner track
only when its integration runs on the live site and shows in `/api/health` `features`.

Constraints: the app runs on devnet; desktop and iOS behaviour stays as it is; UI text lives in the locale files and
values in `config/`; new packages must be at least 14 days old.

## Decision

**Mobile Wallet Adapter on the shop side.**

- `@solana-mobile/wallet-standard-mobile` 0.7.1 (published 2026-11-09). Every package it adds to the lockfile was
  published before 2026-11-14; one transitive type package (`undici-types`) is held at 8.12.4, inside its declared
  range, because the newest match was younger than that.
- The wallet hook of `/kedai` and `/timbang` calls `registerMwa` once per page, and only in an Android browser on a
  secure page. The library is imported dynamically there, so desktop and iOS browsers never download it (a browser test
  checks both). Inside an in-app WebView the library declines to register by itself.
- Chain: the cluster's (`solana:devnet` on the live site). The identity a wallet shows when it asks to connect is
  `app.name`, the public origin (`KEKAL_SITE_URL` or `web.site.url`) and `web.mobileWallet.identityIcon`
  (`icons/icon-192.png`).
- The picker lists the entry under the library's name, "Mobile Wallet Adapter", with one line in the page language
  saying it opens a wallet app on the phone. When no wallet app answers, the picker says so in the page language; the
  library's own English "wallet not found" dialog is switched off. Its other dialogs (the connection spinner and, on
  Chrome versions that ask for it, the local network access prompt) are the library's and are in English.
- Signing: a wallet that can sign (`solana:signTransaction`) keeps the existing path, sign and then `POST /api/submit`,
  which broadcasts. A wallet that reports only sign-and-send once connected (MWA 2.0 makes signing without sending
  optional) sends the transaction itself, and the page only waits for the confirmation. The picker therefore lists
  wallets with either feature.
- The proxy's Content-Security-Policy (`deploy/traefik.yaml.tmpl`) allowed same-origin connections only. That blocks
  the library's WebSocket to the wallet app on the phone (`ws://localhost:<port>`) and the `http://localhost` request it
  makes to bring up Chrome's local network access prompt, so `connect-src` now allows exactly those two. A unit test
  reads the template; a browser test loads `/kedai` under that header and checks that neither is blocked (it fails
  with the previous header).
- `/api/health` `features` lists `solana-mobile` while `web.mobileWallet.enabled` is true.

**The site as an Android app.**

- A Trusted Web Activity of the live site, built with Bubblewrap CLI 1.27.0 (published 2026-10-09) from
  [`apps/android/twa-manifest.json`](../../apps/android/twa-manifest.json): package `com.sasateguh.kekal`, version
  0.1.0 (code 1), Android 7.0 or newer (the browser helper library needs API 24), start page `/`, the paper colour of
  the pages, launcher icons from the web manifest. The app is the site: pages run in Chrome, so the Mobile Wallet
  Adapter entry works inside the app as it does in Chrome. The generated Gradle project is not committed; Bubblewrap
  writes it from that file ([`apps/android/README.md`](../../apps/android/README.md)).
- The release signing key and its passwords live outside the repository. Its SHA-256 certificate fingerprint is public:
  it is in `config/app.json` `web.android` and in the twa manifest, and a test keeps the two equal.
- `/.well-known/assetlinks.json` is built from `web.android` (a route prerendered at build time), so the app opens the
  site full screen without a browser bar.
- A web manifest, `/manifest.webmanifest`: name and description from the locale files, the paper colour, and PNG icons
  (192 and 512, plus a 512 maskable one with the mark inside the safe zone) drawn from `icon.svg` by
  `brand/render-icons.mjs` into `apps/web/public/icons`. The Docker image now copies `apps/web/public`, and the deploy
  smoke test asks for the manifest, an icon and the asset links file.

## Consequences

- Done and tested here: the entry in emulated Android Chrome on `/kedai` and `/timbang` in both languages, the
  "no wallet app" path with the real library, no entry and no library download on desktop Chrome and iPhone WebKit, the
  sign-and-send path in unit tests, a signed release APK and AAB.
- Not done: the app is **not in the Solana dApp Store** (that needs a publisher account, a listing and mainnet
  transactions by the owner); no wallet app on a real Android phone or Seeker has connected yet; the APK has not been
  installed on a device; no offline mode, no notifications. The site has no dark theme, so the app's bars stay light.
- A wallet must be set to devnet: the connection asks for `solana:devnet`, and a wallet on mainnet refuses or warns.
- The signing key is the app's identity: a dApp Store update must be signed with the same key, so losing it means a
  new listing.
- Rollback: `web.mobileWallet.enabled: false` removes the entry and the health feature (the two localhost entries in
  `connect-src` can then go too); an empty `web.android.sha256CertFingerprints` serves an empty statement list, and the
  app then shows a browser bar.
- ADR 0034: with this live, the Seeker (Solana Mobile) track is backed by code the live site runs; the README
  "Integrations" line is updated with the deploy.
