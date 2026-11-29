# 0041. A native Android app for Seeker (Kotlin, Seeker Connect)

Date: 2026-11-29 · Status: accepted

## Context

ADR 0040 made the site an Android app as a Trusted Web Activity (Bubblewrap). The hackathon's "Best Seeker Mobile App"
track (Solana Mobile) states its qualification requirements: start from an official template
(`npx solana-mobile@latest create`), a native Android app (Expo, React Native or Kotlin), and "wrapped web apps are not
accepted, including PWAs packaged with Bubblewrap". Judges install the APK and run the connect and sign flow themselves.
The TWA therefore does not qualify, whatever it does.

## Decision

- A native app in [`apps/seeker`](../../apps/seeker), scaffolded with `npx solana-mobile@latest create` from the official
  `kotlin-compose-minimal` template (Kotlin, Jetpack Compose, Seeker Connect 0.2.0 over Mobile Wallet Adapter), package
  `com.sasateguh.kekal.seeker`, devnet.
- Scope: the shop side, read-only. The app connects a wallet, then signs in with the same challenge the website's
  sign-in uses (`POST /api/session/nonce`, the wallet signs the server's message through Mobile Wallet Adapter,
  `POST /api/session` checks the Ed25519 signature), then shows the shop this wallet owns from `GET /api/shop/<owner>`:
  status, locked reserve, free balance, live warranties, open claims, last check-in and when the shop would be marked
  silent. No transaction is signed, so a fresh wallet with no SOL can run the whole flow. Shop actions stay on the
  website's shop board. A "See a demo shop" button (0.1.1) shows the same board, read only, for a real shop on devnet,
  so someone without a shop (a judge with the Fake Wallet) still sees live data.
- Text in Android string resources, English (`values`) and Malay (`values-ms`); the site URL, chain, wallet identity and
  user agent in `res/values/config.xml`.
- The live site's wallet sessions were switched on (`KEKAL_SESSION_SECRET` set on the server); before this the session
  endpoints answered 503 there.
- Release build not shrunk, so it is the code the emulator run tested; signed with the same release key as the TWA,
  from the environment (`KEKAL_KEYSTORE` and friends).

## Consequences

- Tested on an Android 14 emulator with the Mobile Wallet Adapter Fake Wallet (v2.2.1): connect, authorize, sign the
  challenge, server check, shop board; the signed release APK and a recording are on GitHub release v0.3.0. Not yet run
  on a Seeker or another real phone.
- `/.well-known/assetlinks.json` states this package too (config `web.android.otherPackageNames`, same certificate), so
  wallets can verify the app's identity: the Fake Wallet shows "Verification successful".
- Check-in, deposits and issuing a card from the phone are not in the app yet; the website does them.
