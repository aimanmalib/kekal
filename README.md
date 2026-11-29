<p align="center"><img src="brand/logo-512.png" width="112" height="112" alt="Kekal"></p>

<h1 align="center">Kekal</h1>

<p align="center"><a href="https://github.com/aimanmalib/kekal/actions/workflows/ci.yml"><img src="https://github.com/aimanmalib/kekal/actions/workflows/ci.yml/badge.svg?branch=main" alt="CI"></a> <img src="https://img.shields.io/badge/Solana-Anchor%201.2.2-12261F?style=flat-square" alt="Solana, Anchor 1.2.2"> <img src="https://img.shields.io/badge/program%20tests-73%20passing-E8A23A?style=flat-square" alt="73 program tests passing"> <img src="https://img.shields.io/badge/license-MIT-F4F1EA?style=flat-square" alt="MIT license"><br>
<a href="https://kekal.sasateguh.com/demo">Live demo</a> · <a href="https://youtu.be/7LOC3vipAxU">Demo video</a> · <a href="https://github.com/aimanmalib/kekal/releases/tag/v0.3.0">Seeker app (APK)</a> · <a href="#status">Status</a> · <a href="#run-it-yourself">Run it</a> · <a href="#limits">Limits</a> · <a href="#bahasa-melayu">Bahasa Melayu</a></p>

**The warranty that outlives the shop.** For each sale a shop locks a small reserve in a Solana program. If the shop goes
silent, the buyer is paid.

Submitted to the Dev3pack Global Hackathon (27–29 Nov 2026). Built in Malaysia by Aiman Malib.
Ringkasan Bahasa Melayu: see the last section, [Bahasa Melayu](#bahasa-melayu).

<p align="center"><img src="docs/media/demo-paid.gif" width="300" alt="The no-wallet demo on an iPhone, live on Solana devnet: the shop does not answer the claim in time, anyone may pay the card holder, the button is pressed and 25.00 kUSD reaches the buyer's card."><br><sub>The no-wallet demo on an iPhone, recorded on the live site (devnet), sped up while the shop's answer window runs out.</sub></p>

## Judges in 2 minutes

1. Open the [live demo](https://kekal.sasateguh.com/demo); no wallet is needed. It issues a real warranty on devnet,
   the shop stays silent and the buyer is paid in about 70 seconds, each step linked to its transaction.
2. Watch the [106-second video](https://youtu.be/7LOC3vipAxU).
3. The program is [`3dTk2T83…Uo3X`](https://explorer.solana.com/address/3dTk2T83xQWAat7iWDjfCzijdCQWhstUxFtwLk8HUo3X?cluster=devnet)
   on devnet; `cargo test -p kekal` runs its 73 tests ([Run it yourself](#run-it-yourself)).
4. Talk to [Ask Kekal](https://elevenlabs.io/app/talk-to?agent_id=agent_6801m8jyss73efqsdptr3drmaz7q), the voice agent,
   in English or Malay, or install the [Seeker app](https://github.com/aimanmalib/kekal/releases/tag/v0.3.0) and tap
   **See a demo shop**.

| Dev3pack track | Where to look |
|---|---|
| Best App Overall on Solana | The Anchor program (20 instructions, 73 tests, nine invariants checked on random walks), the [no-wallet live demo](https://kekal.sasateguh.com/demo) that pays out on devnet, [Status](#status) |
| Best DeFi App on Solana | A reserve per warranty, locked in a program-owned SPL token vault and paid to the holder when the shop goes silent: [How it works](#how-it-works), [`programs/kekal`](programs/kekal) |
| Best Solana app built with ElevenLabs | **Listen** reads the card aloud (text to speech) and **Say the fault** turns a spoken claim into text (Scribe), in English and Malay: [ADR 0038](docs/decisions/0038-voice-elevenlabs.md), [`apps/web/src/lib/voice`](apps/web/src/lib/voice). **Ask Kekal**, a public ElevenLabs voice agent, answers questions about Kekal in English or Malay: [talk to it](https://elevenlabs.io/app/talk-to?agent_id=agent_6801m8jyss73efqsdptr3drmaz7q), [ADR 0042](docs/decisions/0042-ask-kekal-voice-agent.md) |
| Best Solana app using Supabase | The live site and keeper store their off-chain data in Supabase Postgres, and the read-aloud audio is cached in a private Supabase Storage bucket so it survives a redeploy: [ADR 0039](docs/decisions/0039-supabase-store-live.md), [ADR 0043](docs/decisions/0043-voice-cache-supabase-storage.md), [`packages/server/src/postgres.ts`](packages/server/src/postgres.ts), [`apps/web/src/lib/voice/storage.ts`](apps/web/src/lib/voice/storage.ts) |
| Best Seeker Mobile App | A native Kotlin app from the official Solana Mobile template (Seeker Connect): [`apps/seeker`](apps/seeker), the signed APK and a recording of the wallet flow on [release v0.3.0](https://github.com/aimanmalib/kekal/releases/tag/v0.3.0), [ADR 0041](docs/decisions/0041-native-seeker-app.md) |

## Why

I write the software for a small solar shop in Malaysia. Every quotation it prints carries a warranty certificate. The
manufacturer stands behind the panel. The shop stands behind the rest: the installation, and being there when something
fails. That part is a promise on paper. If the shop closes, nobody is left to keep it.

In the UK the same gap is closed with insurance: certified solar installers must insure their workmanship guarantee so it
"will be honoured if your company ceases to trade"
([MCS](https://mcscertified.com/installers/help-resources/insurance-backed-guarantee-products/)). Kekal does that job with a
program instead of an insurer.

## How it works

The program holds the reserve, not the shop. It enforces three rules.

1. The shop does not answer a claim in time: the reserve is paid to the buyer.
2. The shop stops sending its heartbeat: it is marked dormant and every live warranty can be paid out.
3. The warranty ends with no open claim: the reserve returns to the shop.

A rejected claim can go to a named arbiter. If the arbiter does not decide in time, the buyer is paid. Every state has an
exit that needs no signature from the shop or the buyer.

Only the shop holds crypto. The buyer gets a QR card, needs no wallet and pays no fees.

![Claim states in the Kekal program: a claim is answered, settled for silence, escalated to the arbiter, or closed; amber states pay the reserve to the warranty holder](docs/media/states.svg)

The diagram follows the status values in [`programs/kekal/src/state.rs`](programs/kekal/src/state.rs). The shop picks its
own windows (time to answer, time to repair, time to dispute, heartbeat interval and grace) when it is created, inside limits
held in a config account. No instruction changes them afterwards, so a buyer can read the rules before trusting the card.

The money side is plain SPL tokens. A shop deposits a stablecoin into a vault owned by the program. Issuing a warranty moves
the reserve from the shop's free balance into that warranty's locked amount, and the shop can only withdraw the free part.
When a warranty is paid out, the locked amount goes to the token account of the current holder. When it is released, it goes
back to the free balance.

The parts around the program (web app, fee relayer, keeper) and the money flow are drawn in
[`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md). The threat model, invariants and review findings are in
[`docs/SECURITY.md`](docs/SECURITY.md).

## Status

- **Program:** 20 instructions, built with Anchor 1.2.2, deployed on devnet at
  [`3dTk2T83xQWAat7iWDjfCzijdCQWhstUxFtwLk8HUo3X`](https://explorer.solana.com/address/3dTk2T83xQWAat7iWDjfCzijdCQWhstUxFtwLk8HUo3X?cluster=devnet).
  All five paths below pass on devnet; every transaction is linked on the [measurements page](docs/MEASURED.md). The deploy key
  is the upgrade authority, so the program can still be upgraded on devnet. The executable hash on devnet matches the local build
  (`solana-verify`, both hashes on the [measurements page](docs/MEASURED.md)).
- **Web app:** runs at [kekal.sasateguh.com](https://kekal.sasateguh.com) on devnet. The [no-wallet demo](https://kekal.sasateguh.com/demo)
  issues a real warranty to a card key made in your browser; paths B and C reached the payout in 72 to 77 seconds, measured
  on the live site in WebKit (iPhone 13) and Chromium ([measurements](docs/MEASURED.md)). A keeper process heartbeats the
  demo shop and sends the steps anyone may send. [`/contoh`](https://kekal.sasateguh.com/contoh) shows all five paths
  from a devnet run, each step linked to its transaction.
- **Shops:** none uses Kekal yet. First on the waitlist is Tun Wan Solar, a solar installer in Malaysia that is looking for
  a warranty system and agreed to be named here (the request came through my brother).
- **Video:** [a 106-second demo](https://youtu.be/7LOC3vipAxU) narrated by an AI clone of my own voice (labelled in the video): the home
  page and the public shop page filmed on the live site, a claim spoken in Malay and the card read aloud by the site's
  ElevenLabs stock voice, the demo paths, the devnet explorer and a replay of the program tests. Music: Sascha Ende,
  ende.app (CC BY 4.0) ([measurements](docs/MEASURED.md#demo-video-cut-5-29-nov-2026)).
- **Built during the hackathon:** a public page for each shop, [`/kedai/<owner>`](https://kekal.sasateguh.com/kedai/HL5rXKX63SEPURLxuWhjvwZFjuiEamqFsdRciqGaMhm8)
  (see the table under [Built during the hackathon](#built-during-the-hackathon)).
- **Integrations:** [Supabase](https://supabase.com) Postgres is the live store for the web app and the keeper
  ([ADR 0039](docs/decisions/0039-supabase-store-live.md)), and Supabase Storage caches the read-aloud audio
  ([ADR 0043](docs/decisions/0043-voice-cache-supabase-storage.md)). [ElevenLabs](https://elevenlabs.io) reads each warranty card
  aloud and turns a spoken claim into text, in English and Malay, with a stock voice
  ([ADR 0038](docs/decisions/0038-voice-elevenlabs.md)), and [Ask Kekal](https://elevenlabs.io/app/talk-to?agent_id=agent_6801m8jyss73efqsdptr3drmaz7q), an ElevenLabs voice agent, explains
  Kekal by voice ([ADR 0042](docs/decisions/0042-ask-kekal-voice-agent.md)). On Android, the shop and arbiter boards connect a phone wallet
  (Seeker Seed Vault, Phantom, Solflare) through the [Solana Mobile Wallet Adapter](https://docs.solanamobile.com), and
  the site installs as an Android app ([ADR 0040](docs/decisions/0040-solana-mobile.md)). A native Kotlin app for Seeker signs a
  shop in through Seeker Connect ([ADR 0041](docs/decisions/0041-native-seeker-app.md)).
  [`/api/health`](https://kekal.sasateguh.com/api/health) lists all three under `features`.
- **Native app for Seeker:** [`apps/seeker`](apps/seeker), from the official Solana Mobile template (Kotlin, Jetpack
  Compose, Seeker Connect), package `com.sasateguh.kekal.seeker`. A shop connects its wallet, signs the site's sign-in
  challenge (no transaction, no fee) and sees its shop from devnet: status, locked reserve, live warranties, open claims,
  last check-in. Tested on an Android 14 emulator with the Mobile Wallet Adapter Fake Wallet; a signed APK and the
  recording are attached to the GitHub release. Not yet on a real Seeker.
- **Android app (web):** the live site as a Trusted Web Activity ([`apps/android`](apps/android)), package
  `com.sasateguh.kekal`, tied to the site by Digital Asset Links; a signed release APK is attached to the GitHub release.
  Not yet in the Solana dApp Store, and not yet tried with a wallet app on a real phone.

## Try it

The quickest look is the [live demo](https://kekal.sasateguh.com/demo). In the demo, **Say the fault** lets you file the claim by
voice and **Listen** under the card reads it aloud, in English or Malay (`?lang=ms`). On Android, the
[Seeker app](apps/seeker) (APK on [release v0.3.0](https://github.com/aimanmalib/kekal/releases/tag/v0.3.0)) connects any Mobile
Wallet Adapter wallet, signs in with the site's challenge and shows a real shop from devnet. To run the paths yourself, use the lifecycle script. It starts a throwaway local validator with the built program, creates a
config, a demo stablecoin, a shop and five warranties, then walks each warranty down one path and checks the final state on
chain:

| Path | What happens | Ends as |
|------|--------------|---------|
| A | Buyer claims, shop accepts, buyer confirms the repair | claim Resolved, warranty Active |
| B | Buyer claims, shop stays silent past its window, anyone settles | reserve paid to the buyer |
| C | Shop stops its heartbeat, anyone declares it dormant, the buyer is paid | reserve paid to the buyer |
| D | Warranty ends with no claim, anyone releases it | reserve back to the shop |
| E | Shop rejects, buyer escalates, the arbiter rules for the buyer | reserve paid to the buyer |

The same paths B and C also run in a browser on the web app's `/demo` page, with no wallet. This capture is
WebKit emulating an iPhone 13 at the end of path B, taken by the browser tests below against a local validator:

![The /demo page on an iPhone-sized screen after path B: three steps (warranty issued, claim filed, reserve paid), each with a link to its public record, and the warranty card stamped Paid](docs/media/demo-silent-paid-iphone.png)

## Run it yourself

You need Rust, the Solana CLI (Agave) 4.3.2, Anchor 1.2.2 (via `avm`), Node 22.12 or later and pnpm. The exact versions are pinned in
[ADR 0001](docs/decisions/0001-toolchain.md) and `rust-toolchain.toml`.

```bash
git clone https://github.com/aimanmalib/kekal && cd kekal
anchor build                                    # builds target/deploy/kekal.so and the IDL
cargo test -p kekal                             # program tests in LiteSVM (needs the build above)
pnpm install --frozen-lockfile && pnpm test     # SDK and script tests (Vitest)
bash scripts/localnet.sh                        # paths A to E on a throwaway local validator
```

`scripts/localnet.sh` reads its ports from [`config/app.json`](config/app.json) (RPC 18899) and removes its ledger when it
exits. Each command above was run once, in order, from a clean archive of this repository on Linux x86-64, and each exited
with status 0; the counts are in the next section. The first `anchor build` compiles every dependency and takes a while.

## Tests

Counts from CI on 29 Nov 2026 (the video cut tests on 28 Nov, the lifecycle runs on 25 Nov); commands and run times are
on the [measurements page](docs/MEASURED.md).

[CI](.github/workflows/ci.yml) runs on every push to `main`: format, `anchor build`, the IDL check, clippy and the program tests;
then lint, typecheck, the SDK, server, keeper, script and web tests, the Postgres store tests and the web build. The local
validator runs and the browser tests stay in `scripts/gerbang-ujian.sh` and `scripts/e2e.sh`
([ADR 0026](docs/decisions/0026-public-ci.md)).

| Suite | Where | Count | Result |
|-------|-------|-------|--------|
| Program tests (LiteSVM, fixed clock, no sleeps) | `programs/kekal/tests/` | 73 | pass |
| SDK tests (PDAs, instruction builders, decoders, hashing vectors) | `packages/sdk/test/` | 55 | pass |
| Web app tests (RPC proxy, fee relayer, sessions, request limits, demo, warranty page, shop board, cards, locales, program status, home page, form images, public shop page, shared warranty reads, voice, audio byte ranges, voice cache in Supabase Storage, Android asset links, reviewer links) | `apps/web/test/` | 350 | pass |
| Script tests (cluster config, locales, how warranties are issued, deploy checks, RPC pacing) | `scripts/test/` | 23 | pass |
| Keeper tests (heartbeats, dormant shops, due settling steps, image bundle) | `apps/keeper/test/` | 10 | pass |
| Deploy script tests (uptime alerts, image smoke test, proxy route template) | `scripts/test/deploy.test.sh` | 9 | pass |
| Video cut tests (narration timing, subtitle splitting, cut file, explorer shots) | `scripts/video/test_cut.py` | 22 | pass |
| Server package tests (store on SQLite, keys, RPC failover, demo shop funding) | `packages/server/test/` | 22 | pass |
| Store tests on a throwaway Postgres container | `scripts/test-postgres.sh` | 19 | pass |
| Lifecycle paths A to E on a local validator | `scripts/lifecycle.ts` | 5 | pass |
| Lifecycle paths A to E on devnet ([transactions](docs/MEASURED.md)) | `scripts/lifecycle.ts --cluster devnet` | 5 | pass |
| Browser tests (Playwright: Chromium desktop and WebKit iPhone 13) | `e2e/tests/` | 7 per browser | pass |

The program tests set the clock directly, so every deadline is checked on both sides of its edge: answering at the last
second of the window passes, one second later fails, and settling for silence fails at that same last second and passes one
second later. The property tests run seeded random walks and check nine invariants after every step: the vault covers the books and the
locked balance equals the live reserves; no token or lamport is created or lost anywhere; each warranty pays its reserve once,
in full, to its holder of record; statuses move only along the edges the program allows, and only once due; the shop's
counters match its warranties; and every privileged instruction sent with a wrong signer or a swapped account fails and
changes nothing. An 18-minute local run of 104,100 steps (15,555 of them adversarial) found no violation
([measurements](docs/MEASURED.md), [ADR 0037](docs/decisions/0037-invariant-random-walks.md)). A liveness test checks that each open
state's exit is refused one second early and accepted on time. The attack tests try another shop's vault, a fake mint, a
warranty paired with the wrong shop, a second payout by another route, a missing signature, a former holder, extreme
windows and amounts, and a deposit in the wrong mint.

The browser tests start their own local validator, sample warranties and test wallets, serve the built web app and then
drive it: path B and path C on `/demo` until the reserve is paid; on `/kedai` a seller with an injected test wallet opens a
shop, deposits, checks in and issues a card (the PDF and both PNG cards are downloaded and checked), the buyer activates it
on a phone and claims, the shop rejects, the buyer escalates and the arbiter pays the buyer on `/timbang`; and every page in
English and Bahasa Melayu at 390 and 320 px wide must not scroll sideways. Run them with `bash scripts/e2e.sh` after
`anchor build`; the port, widths and pages are in [`config/e2e.json`](config/e2e.json).

## Instructions

| # | Instruction | Signed by | What it does |
|---|-------------|-----------|--------------|
| 1 | `init_config` | first caller (becomes admin) | Creates the config: window limits, allowed mints, pause flag |
| 2 | `set_config` | admin | Changes the limits, the allowed mints and the pause flag (pause stops new shops and warranties only) |
| 3 | `create_shop` | shop owner | Creates the shop, its vault and its windows; names an arbiter or takes the config's default |
| 4 | `update_shop_profile` | shop owner | Replaces the hash of the shop's public profile |
| 5 | `deposit` | shop owner | Moves stablecoin into the shop's vault (free balance) |
| 6 | `withdraw` | shop owner | Takes free balance back; locked reserves cannot move |
| 7 | `issue_warranty` | shop owner | Locks a reserve for one sale and names the holder key on the QR card |
| 8 | `heartbeat` | shop owner | Proves the shop is alive and pushes back the dormant deadline |
| 9 | `transfer_holder` | holder | Hands the warranty to a new key, for example when the product is sold |
| 10 | `file_claim` | holder | Opens a claim with the hash of the evidence |
| 11 | `respond_claim` | shop owner | Accepts (repair window starts) or rejects (dispute window starts) |
| 12 | `confirm_resolved` | holder | Confirms the repair; the warranty is Active again |
| 13 | `escalate` | holder | Sends a rejected claim, or an unfinished repair, to the arbiter |
| 14 | `resolve_dispute` | arbiter | Rules for the buyer (paid) or for the shop (dismissed) |
| 15 | `settle_unanswered` | anyone | Pays the holder when the shop missed the answer window |
| 16 | `close_stale` | anyone | Closes a claim nobody escalated in time; the warranty is Active again |
| 17 | `settle_stale_dispute` | anyone | Pays the holder when the arbiter missed its deadline |
| 18 | `declare_dormant` | anyone | Marks a shop dormant once heartbeat plus grace has passed |
| 19 | `claim_orphan` | anyone | Pays the holder of a live warranty from a dormant shop |
| 20 | `release_expired` | anyone | Returns the reserve of an ended, unclaimed warranty to the shop |

There is no `close` instruction for warranties or claims: a record stays on chain so a buyer can always look it up. Why each
rule looks the way it does is written down in the [decision records](docs/DECISIONS.md).

## Built before vs during

The Dev3pack Global Hackathon runs 27–29 Nov 2026. Everything below was built before the event; the commit history is the
record, and the git tag [`pre-hackathon`](https://github.com/aimanmalib/kekal/tree/pre-hackathon) marks the state of the
repository at the end of this table.

| Dates (2026) | What | Commits |
|--------------|------|---------|
| 13 Nov | Repository, license, name check, toolchain pin (Anchor 1.2.2) | `d982bb6` to `6b582b3` |
| 13 Nov | Program accounts and instructions 1–14 with LiteSVM tests | `bf3a80c` to `f67fa99` |
| 14 Nov | Instructions 15–20 (settlement that needs no signature, dormant shop, expiry) | `6bc52fc`, `94f00bd` |
| 14 Nov | Property, liveness and attack tests (72 program tests in total) | `6a3b2ec`, `86e94c9` |
| 14 Nov | pnpm workspace, TypeScript SDK, lifecycle script for paths A to E | `6877e23` to `76c1afb` |
| 15–18 Nov | Build housekeeping (sweeping old cargo artifacts) | `07519bb` to `aa4c03e` |
| 22 Nov | Lifecycle fix (heartbeat and issue in one transaction for the dying shop), this README, diagram and capture | `6489873`, `93d7659` |
| 22 Nov | Web app skeleton (Next.js, locales, RPC proxy, store), fee relayer and wallet sessions | `90303be` to `b535cc7` |
| 23 Nov | AI_USAGE.md and link previews | `ce77658` to `3155278` |
| 23 Nov | Server package, keeper, no-wallet demo API and `seed-demo` | `d409976` to `cacb6d2` |
| 23 Nov | Warranty page `/w`, read-only `/semak`, guided `/demo` and `/contoh` | `1bdd3ce` to `0b308b3` |
| 23 Nov | Shop board `/kedai`, arbiter board `/timbang`, printed cards | `a5852d7` to `ee75e0e` |
| 23 Nov | Browser end-to-end tests (Chromium and WebKit iPhone 13) and the `/demo` capture above | `b9519a1` to `bd33c97` |
| 24 Nov | AI_USAGE and README brought up to date, favicon, deploy code (image, compose, proxy route, uptime check, image smoke test) | `22b511d` to `779c495` |
| 24–25 Nov | Honest pages while the program was not deployed, first deploy of the web app, home page with the card in a phone | `d1080cf` to `a491df1` |
| 25 Nov | Program deployed to devnet with `init_config` in the same run, paths A to E on devnet | `b036b20`, `50ed5d7` |
| 25 Nov | Home page part two, form images, demo video tools | `2776a98` to `d07f589` |
| 25 Nov | Security review fixes, `docs/SECURITY.md` and `docs/ARCHITECTURE.md` | `d437968`, `5ebd1f8` |
| 25 Nov | Postgres store adapter behind an async store interface | `bf03fe0`, `72c4517` |
| 25 Nov | Live site switched to devnet with RPC failover, demo timed on the live site, devnet hash matches the build | `49e2228` to `7d3ffa3` |
| 25 Nov | Explorer shots for the demo video | `2651d44` |
| 25 Nov | README v2 and a measurement for every public number | `50b63e8` |
| 25 Nov | Health check reports the fee relayer's balance and live integrations | `ed170e4` to `bf9968e` |
| 25 Nov | Phone audit of every page in both languages, 44 px record link, Anchor client loaded on demand on `/w` | `f2a4e8c` to `653426e` |
| 25–27 Nov | Public source link, CI, form images, demo video cut, demo funding, fixes | `985d6f8` to `506facb` |

## Built during the hackathon

Kick Off was on 27 Nov 2026 at 15:00 UTC. The tag
[`hackathon-start`](https://github.com/aimanmalib/kekal/tree/hackathon-start) marks the last commit before it;
`git log hackathon-start..main` lists everything below.

| Date (2026) | What | Commits |
|-------------|------|---------|
| 27 Nov | Public shop page [`/kedai/<owner>`](https://kekal.sasateguh.com/kedai/HL5rXKX63SEPURLxuWhjvwZFjuiEamqFsdRciqGaMhm8): before buying, anyone sees the reserve a shop has locked, its live warranties, its last and next check-in, the claim windows and the arbiter, each figure linked to the explorer, with a QR slip to print on a quote. Linked from the warranty page and the shop board; no program change | `114a049`, `93d656a` |
| 27 Nov | The live demo holds up when several people use it at once: reads of one warranty are shared and reused for two seconds (two RPC calls per repeat read instead of seven or more), a rate-limited RPC gives 503 with Retry-After instead of 502, and `/demo` keeps checking after a failed read instead of showing the claim form again. Eight simultaneous reads: 8 × 200; two demo runs at once both paid. No program change | `d98dca8`, `cd37d93` |
| 28 Nov | Demo video cut 4: a phone scene of the public shop page with its own narration line, the home page re-filmed from the live site, a louder mix; the How it works screens on the home page load with the page | `da21685`, `88fd188`, `80ba3d8` |
| 29 Nov | Demo video narrated by an AI clone of my voice with a music bed, a recording of the demo under the README title, contributing guide, security policy and changelog, release `v0.1.0` | `c394ce5` to `0eccdf5` |
| 29 Nov | Voice with ElevenLabs: **Listen** reads the warranty card aloud in English or Malay, and **Say the fault** turns a spoken claim into text the buyer checks and edits before filing it. A stock voice; each text is generated once and cached; daily limits. No program change | `fd1e3a5` |
| 29 Nov | The live site and keeper moved to the Supabase Postgres store: the adapter from 25 Nov switched on, rows copied from SQLite with matching counts, the live demo run again to the payout | configuration only |
| 29 Nov | Property tests: nine invariants instead of four (conservation, one exact payout, allowed status edges, counters, locked reserve) and wrong-signer and swapped-account transactions mixed into the random walks; 104,100 steps with no violation; 73 program tests. No program change | `c9a19f3` to `b5bd0af` |
| 29 Nov | Solana Mobile: the Mobile Wallet Adapter entry in the shop and arbiter wallet picker on Android (EN + BM texts), a web manifest and icons, `/.well-known/assetlinks.json`, and the site as an Android app (Trusted Web Activity, signed APK and AAB) | `38befd4` to `e3e9ab6` |
| 29 Nov | A native Android app for Seeker from the official Solana Mobile template (Kotlin, Seeker Connect): connect, sign the site's sign-in challenge, see the shop from devnet, EN + BM; tested with the Fake Wallet on an emulator. The card audio answers byte ranges (206) so Listen plays in iOS Safari. No program change | `f0bca75`, [`apps/seeker`](apps/seeker) |

## Related work

- [Resvyn](https://github.com/mystiquemide/resvyn) (BOT Chain): a merchant funds a warranty reserve before coverage is
  issued, and an evaluator signs each claim decision that the contract verifies.
- [Warrantoken](https://github.com/Warrantoken/warrantoken-contract) (Ethereum): warranties registered on chain and looked up
  by QR code.
- [Soroban warranty tracker](https://github.com/sharifmdathar/soroban-warranty-tracker) (Stellar): a registry that tracks
  product warranties in a Soroban contract.
- [POP, Proof of Purchase](https://base-batch-india.devfolio.co/projects/pop-warranty-bafc) (Base): warranty records as
  on-chain tokens, with no reserve behind them.

Where Kekal differs: silence pays (no evaluator or oracle decides a claim the shop ignores), a dormant-shop switch pays every
live warranty, the buyer holds a QR bearer key with no wallet and no fees, and every state has an exit with a deadline.
Escrow checkouts for social commerce protect a buyer until delivery; Kekal covers the years after the sale, including the
case where the seller is gone.

## Limits

The full list, with the threat model behind it, is in [`docs/SECURITY.md`](docs/SECURITY.md).

- **Devnet only.** The program has not been audited. Do not use it with real money.
- **No cash-out to ringgit.** A buyer who is paid receives a stablecoin on a key; turning that into ringgit is outside the
  program.
- **The arbiter is trusted.** The shop names it, or takes the default arbiter in the config. The program only makes sure the arbiter cannot be the shop owner and
  that an arbiter who does nothing still loses to the deadline.
- **`init_config` is taken by its first caller.** Whoever calls it first after a deploy becomes the admin. It is not yet
  tied to the program's upgrade authority; the deploy script calls it right after the deploy and stops unless the deploy
  key is the admin, which it is on devnet.
- **Someone has to send the settling transactions.** The exits need no signature from the shop or the buyer, but a
  transaction still has to be sent. If no keeper or person sends it, the money waits in the vault until someone does.
- **The shop must hold a stablecoin and lock capital.** That is a real cost for a small shop, and the reserve per sale is a
  shop decision.
- **The QR card is a bearer key.** Whoever holds the card can claim. A lost card can be moved to a new key with
  `transfer_holder` only while the old key is still at hand.
- **Voice goes through a provider.** The read-aloud text and a spoken claim are sent to ElevenLabs; the recording is not
  kept by Kekal, and voice stops at a daily limit.

## AI disclosure

I write software for small businesses in Malaysia. Rust and Solana are new to me. The design, code, tests and this README
were produced with AI coding agents (Claude Code) that I run on my own server, and checked by separate AI review sessions.
I am responsible for this project. [AI_USAGE.md](AI_USAGE.md) lists the tools, what the AI produced, what I did,
how the work was checked and the limits of that review. The demo video is narrated by an AI clone of my own voice
(ElevenLabs), made from my recordings; its music is by Sascha Ende, ende.app (CC BY 4.0). On the site, the read-aloud
card uses a stock ElevenLabs voice, never my clone, and is labelled as an AI voice.

## License

MIT. See [LICENSE](LICENSE).

## Bahasa Melayu

**Kekal: waranti yang kekal walaupun kedai tiada lagi.** Bagi setiap jualan, kedai mengunci sedikit rizab dalam program Solana.
Program itu, bukan kedai, yang memegang wang tersebut dan menguatkuasakan tiga peraturan:
1. Kedai tidak menjawab tuntutan dalam tempoh yang ditetapkan: rizab dibayar kepada pembeli.
2. Kedai berhenti menghantar degupan: kedai ditanda dorman dan setiap waranti yang masih hidup boleh dibayar.
3. Waranti tamat tanpa tuntutan terbuka: rizab pulang kepada kedai.
Pembeli hanya memegang kad QR; tiada dompet, tiada yuran. Tuntutan yang ditolak boleh dibawa kepada penimbang tara bernama.
Keadaan kini: program sudah dipasang di devnet (alamat di atas) dan kelima-lima laluan lulus di sana. Demo tanpa dompet
di laman hidup berjalan atas devnet: https://kekal.sasateguh.com/demo (`?lang=ms` untuk Bahasa Melayu). Hanya untuk devnet.
Kad waranti boleh dibacakan dalam Bahasa Melayu atau Inggeris, dan pembeli boleh menyebut kerosakan untuk tuntutan (ElevenLabs,
suara stok). Data luar rantaian disimpan dalam Postgres Supabase, dan audio kad dicache dalam Supabase Storage. Aplikasi Android asli untuk Seeker (`apps/seeker`) membolehkan
kedai menyambung dompet, log masuk dengan tandatangan dan melihat kedainya di devnet.
Butiran penuh, arahan menjalankan dan had projek ada dalam bahagian bahasa Inggeris di atas. Lesen MIT.
