# Kekal for Android

A Trusted Web Activity (TWA) of the live site, `https://kekal.sasateguh.com`: the site full screen in Chrome, installed as
an Android app (ADR 0040). There is no second code base: the pages are the web app in `apps/web`, so the shop board's
Mobile Wallet Adapter entry works inside the app as it does in Chrome. The app is not in the Solana dApp Store yet.

## Files

- `twa-manifest.json`: the [Bubblewrap](https://github.com/GoogleChromeLabs/bubblewrap) project. Package
  `com.sasateguh.kekal`, host, start page, colours, icon URLs (the site's web manifest icons), version, and the SHA-256
  fingerprint of the release certificate. Bubblewrap generates the Gradle project from this file; that project is not
  committed.

The site serves what the app needs: `/.well-known/assetlinks.json` (from `config/app.json` `web.android`, which must
match `packageId` and `fingerprints` here; a test checks), `/manifest.webmanifest` and `/icons/*.png`.

## Build

Needs Node 22, a JDK 17, the Android SDK command-line tools with build-tools 36.1.0 and platform 36, and Bubblewrap
CLI 1.27.0. The release keystore and its passwords stay outside the repository.

```sh
# --before keeps Bubblewrap's own dependencies at the versions the first build used.
npm install --prefix "$TOOLS/bubblewrap" --before=2026-11-14 @bubblewrap/cli@1.27.0
BW="$TOOLS/bubblewrap/node_modules/.bin/bubblewrap"
# Bubblewrap's own config file, .bubblewrap/config.json in your home folder: {"jdkPath": "<JDK 17>", "androidSdkPath": "<SDK>"}.
# The SDK folder must hold bin/sdkmanager (link it to cmdline-tools/latest/bin if needed).

# In a folder outside the repository (the site must already serve the manifest and icons):
"$BW" update --skipVersionUpgrade --manifest="$REPO/apps/android/twa-manifest.json" --directory=.
export BUBBLEWRAP_KEYSTORE_PASSWORD=... BUBBLEWRAP_KEY_PASSWORD=...
"$BW" build --manifest="$REPO/apps/android/twa-manifest.json" --signingKeyPath="$KEYSTORE" --signingKeyAlias=kekal
```

The build writes `app-release-signed.apk` and `app-release-bundle.aab`. Check the certificate before handing either out:

```sh
"$ANDROID_SDK/build-tools/36.1.0/apksigner" verify --print-certs app-release-signed.apk   # SHA-256 = fingerprints[0]
```

For a new release, raise `appVersionCode` and `appVersionName` in `twa-manifest.json` (or run `update` without
`--skipVersionUpgrade`). A new signing key needs its fingerprint added to both files and a deploy of the site before
the app opens without a browser bar.

## After a deploy

Google's checker should list the app for the site:
`https://digitalassetlinks.googleapis.com/v1/statements:list?source.web.site=https://kekal.sasateguh.com&relation=delegate_permission/common.handle_all_urls`.
