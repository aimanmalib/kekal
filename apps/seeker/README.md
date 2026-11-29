# Kekal for Seeker (native Android)

A native Android app for shops, built from the official Solana Mobile template
(`npx solana-mobile@latest create`, template `kotlin-compose-minimal`: Kotlin, Jetpack Compose and Seeker Connect over
the Mobile Wallet Adapter). Package `com.sasateguh.kekal.seeker`, Solana devnet. Decision record:
[ADR 0041](../../docs/decisions/0041-native-seeker-app.md).

## What it does

1. **Connect** a wallet through Mobile Wallet Adapter: the Seed Vault Wallet on a Seeker, or any Android wallet
   (Phantom, Solflare, the Fake Wallet).
2. **Sign in to Kekal**: the app asks the live site for a one-time challenge (`POST /api/session/nonce`), the wallet
   signs it, and the site checks the Ed25519 signature (`POST /api/session`). No transaction and no fee, so a new
   wallet with no SOL can run it.
3. **Your shop on devnet**: the shop this wallet owns, read from the program through `GET /api/shop/<owner>`: status,
   locked reserve, free balance, live warranties, open claims, last check-in and when the shop would be marked silent,
   with a link to its public page. A wallet with no shop is told so and pointed to the no-wallet demo.
4. **See a demo shop** (0.1.1): the same board for a real shop on devnet, read only, so the app shows live data before
   you own a shop. Its owner address is in `res/values/config.xml`.

English and Malay follow the phone's language (`res/values`, `res/values-ms`). The site URL, chain and wallet identity
are in `res/values/config.xml`.

## Build

Needs JDK 21 and the Android SDK (platform 37).

```bash
cd apps/seeker
echo "sdk.dir=/path/to/android/sdk" > local.properties
./gradlew assembleDebug                      # app/build/outputs/apk/debug/app-debug.apk
# release, signed from the environment (the keystore stays outside the repository):
KEKAL_KEYSTORE=/path/to/release.keystore KEKAL_KEYSTORE_PASSWORD=... KEKAL_KEY_PASSWORD=... ./gradlew assembleRelease
```

The release build is not shrunk, so it is the same code the emulator run below used. A signed APK is attached to the
GitHub release.

## Tested

On an Android 14 (API 34, x86_64) emulator with the Mobile Wallet Adapter Fake Wallet v2.2.1
(`fakewallet-v1-debug.apk` from the
[mobile-wallet-adapter releases](https://github.com/solana-mobile/mobile-wallet-adapter/releases)) against the live
site: connect, authorize, sign the challenge, the site's signature check and the shop board, recorded end to end.

The site's `/.well-known/assetlinks.json` states this package with the release certificate, so the wallet shows the
app's identity as verified. Not yet: a Seeker or another real phone, and shop actions (check-in, deposit, issuing a card),
which stay on the website's shop board.
