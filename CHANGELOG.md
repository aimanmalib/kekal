# Changelog

All notable changes to this project are listed here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## [Unreleased]

### Changed

- Demo video cut 5 (106 s) with the spoken claim and the card read aloud; README table of the hackathon tracks.
- Seeker app 0.1.1: a read-only demo shop from devnet on the main screen.
- Ask Kekal: a public ElevenLabs voice agent that explains Kekal in English or Malay (ADR 0042).
- The read-aloud audio is cached in Supabase Storage too, so it survives a redeploy (ADR 0043).

## [0.3.0] - 2026-11-29

A native Android app for Seeker, on the last day of the hackathon.

### Added

- Property tests: nine invariants after every step of the random walks, wrong-signer and swapped-account transactions mixed
  in, sizes and replay from `KEKAL_FUZZ_*`; 73 program tests (ADR 0037). The program itself is unchanged.
- Home page links for reviewers: the demo video and the Android app.
- A native Android app for Seeker (`apps/seeker`, ADR 0041): from the official Solana Mobile template (Kotlin, Seeker
  Connect), a shop connects its wallet, signs in and sees its shop from devnet, in English and Malay.

### Fixed

- Listen on iPhones: the card audio answers byte-range requests (206), which iOS Safari needs to play it.
- Wallets can verify the native app's identity: `/.well-known/assetlinks.json` also states `com.sasateguh.kekal.seeker`.

## [0.2.0] - 2026-11-29

Voice, Supabase and Solana Mobile, added after the first submission and before the edit deadline.

### Added

- Voice with ElevenLabs: the warranty card read aloud in English or Malay, and a spoken claim turned into text the buyer
  checks before filing (ADR 0038).

- Solana Mobile: the Mobile Wallet Adapter on the shop and arbiter boards in Android browsers, and the site as an
  Android app (Trusted Web Activity) (ADR 0040).

### Changed

- The live site and keeper run on the Supabase Postgres store (ADR 0039).

## [0.1.0] - 2026-11-29

The version submitted to the Dev3pack Global Hackathon (27–29 Nov 2026).

### Added

- An Anchor program on Solana devnet with 20 instructions and 72 program tests. A shop locks a reserve for each warranty;
  the buyer is paid when the shop misses a claim deadline or stops checking in; the reserve returns to the shop when a
  warranty ends with no claim.
- The web app at kekal.sasateguh.com: the shop board, a QR warranty card for buyers with no wallet, a no-wallet demo and
  finished examples of all five paths, in English and Malay.
- A fee relayer and a keeper, so buyers pay no fees and the steps anyone may send are sent on time.
- Built during the hackathon: a public page for each shop (`/kedai/<owner>`) with its locked reserve, live warranties
  and last check-in.
- A demo video narrated by an AI clone of the builder's voice.

[0.3.0]: https://github.com/aimanmalib/kekal/releases/tag/v0.3.0
[0.2.0]: https://github.com/aimanmalib/kekal/releases/tag/v0.2.0
[0.1.0]: https://github.com/aimanmalib/kekal/releases/tag/v0.1.0
