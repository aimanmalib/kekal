# Decisions

Index of the architecture decision records (ADRs) for Kekal; each record explains one decision, the options weighed and why.

| ADR | Title | Status |
|-----|-------|--------|
| [0000](decisions/0000-name.md) | Project name "Kekal" | accepted |
| [0001](decisions/0001-toolchain.md) | Toolchain versions | accepted |
| [0002](decisions/0002-program-accounts.md) | Program accounts, token program and pause scope | accepted |
| [0003](decisions/0003-claims-and-disputes.md) | Claims, escalation window and payouts | accepted |
| [0004](decisions/0004-permissionless-settlement.md) | Permissionless settlement and the dormant shop | accepted |
| [0005](decisions/0005-property-and-attack-tests.md) | Property, liveness and attack tests | accepted |
| [0006](decisions/0006-sdk-and-monorepo.md) | TypeScript SDK, hashing and the test gate | accepted |
| [0007](decisions/0007-target-sweep.md) | Sweeping old cargo artifacts from target/ | accepted |
| [0008](decisions/0008-web-skeleton.md) | Web app skeleton, RPC proxy and off-chain store | accepted |
| [0009](decisions/0009-relayer-and-sessions.md) | Fee relayer and wallet sessions | accepted |
| [0010](decisions/0010-link-previews-and-robots.md) | Link previews and robots.txt | accepted |
| [0011](decisions/0011-keeper-and-demo-api.md) | Keeper, no-wallet demo API and demo seeding | accepted |
| [0012](decisions/0012-warranty-page.md) | Warranty page and read-only check | accepted |
| [0013](decisions/0013-demo-and-examples.md) | Guided demo and finished examples | accepted |
| [0014](decisions/0014-shop-and-arbiter-boards.md) | Shop and arbiter boards | accepted |
| [0015](decisions/0015-browser-tests.md) | Browser end-to-end tests | accepted |
| [0016](decisions/0016-deploy-and-program-not-deployed.md) | Deploy image and script; honest state before the program is deployed | accepted |
| [0017](decisions/0017-devnet-deploy.md) | Devnet deploy in one script, Config created in the same run | accepted |
| [0018](decisions/0018-home-page-screens.md) | Home page steps use real screens from the browser tests | accepted |
| [0019](decisions/0019-demo-video-footage.md) | Demo video footage from the browser tests, narration from a stock voice | accepted |
| [0020](decisions/0020-demo-video-cut.md) | The demo video is cut by a script from a scene list, and measured before use | accepted |
| [0021](decisions/0021-security-review-fixes.md) | Fixes from the security review of the program and the relayer | accepted |
| [0022](decisions/0022-postgres-store.md) | Postgres store behind the same interface | accepted |
| [0023](decisions/0023-live-site-on-devnet.md) | The live site on devnet | accepted |
| [0024](decisions/0024-explorer-footage.md) | Explorer footage of the devnet run in the demo video | accepted |
| [0025](decisions/0025-anchor-on-demand.md) | The warranty page loads the Anchor client on demand | accepted |
| [0026](decisions/0026-public-ci.md) | Public CI runs the test gate without a local validator | accepted |
| [0027](decisions/0027-demo-funding.md) | The public demo pays only rent it needs, and reports runs left | accepted |
| [0028](decisions/0028-live-footage.md) | Demo footage is filmed on the public devnet site, in English | accepted |
| [0029](decisions/0029-video-v3-cut.md) | Third video cut: zoomed product panels, measured silence and frozen frames | accepted |
| [0030](decisions/0030-language-link-and-public-polish.md) | `?lang=` picks the language, home screens from the live site, favicon.ico | accepted |
| [0031](decisions/0031-home-first-screen.md) | Home first screen: title, one sentence, demo button, the printed card beside the paid phone | accepted |
| [0032](decisions/0032-public-shop-page.md) | Public shop page `/kedai/<owner>`: reserve, check-ins and claim windows linked to the explorer, cached, printable QR slip | accepted |
| [0033](decisions/0033-shared-warranty-reads.md) | Shared warranty reads (single-flight, 2 s reuse, two RPC calls per repeat read), 503 + Retry-After on rate limits, `/demo` keeps checking after a failed read | accepted |
| [0034](decisions/0034-hackathon-tracks.md) | Hackathon tracks: Best App Overall and Best DeFi only; partner tracks only when their integration runs on the live site | accepted |
| [0035](decisions/0035-video-cut-v3b.md) | Fourth video cut: a scene of the public shop page built during the hackathon, the home page re-filmed, a louder mix | accepted |
| [0036](decisions/0036-narration-builder-voice-clone.md) | Demo narration read by an AI clone of the builder's own voice, cut retimed to it, music bed | accepted |
| [0037](decisions/0037-invariant-random-walks.md) | Random walks also check conservation, exact once-only payouts, allowed and timely status edges, counters and the locked reserve (I5 to I9), and send wrong-signer and wrong-account transactions that must change nothing; size and replay from KEKAL_FUZZ_* | accepted |
| [0038](decisions/0038-voice-elevenlabs.md) | Voice with ElevenLabs: the card read aloud and a spoken claim, stock voice, cached, daily limits | accepted |
| [0039](decisions/0039-supabase-store-live.md) | The live site and keeper run on the Supabase Postgres store | accepted |
| [0040](decisions/0040-solana-mobile.md) | Solana Mobile: Mobile Wallet Adapter on the shop and arbiter boards (Android only) and the site as an Android app (TWA, Digital Asset Links); not yet in the dApp Store | accepted |
| [0041](decisions/0041-native-seeker-app.md) | A native Android app for Seeker from the official Solana Mobile template (Kotlin, Seeker Connect): wallet sign-in and the shop board, read-only; the TWA does not qualify for the Seeker track | accepted |
| [0042](decisions/0042-ask-kekal-voice-agent.md) | Ask Kekal: a public ElevenLabs voice agent (English and Malay, stock voice) that explains Kekal from the README | accepted |
| [0043](decisions/0043-voice-cache-supabase-storage.md) | The read-aloud audio cached in a private Supabase Storage bucket between the disk and ElevenLabs, fail-safe | accepted |

New decisions: add an ADR as `decisions/NNNN-short-title.md` and a line here.
