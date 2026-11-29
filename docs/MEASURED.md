# Measured

Every number on this page comes from a command run against the cluster named, with the raw output kept in
[`docs/measured/`](measured/). Public claims about Kekal use only these numbers.

## Program on devnet (25 Nov 2026, UTC)

| Item | Value |
|---|---|
| Program id | [`3dTk2T83xQWAat7iWDjfCzijdCQWhstUxFtwLk8HUo3X`](https://explorer.solana.com/address/3dTk2T83xQWAat7iWDjfCzijdCQWhstUxFtwLk8HUo3X?cluster=devnet) |
| Program data account | `5evFKxuStMT4fLc7vLcr5CXGnQYz4Bgco83tN1YzZfn6` |
| Upgrade authority | `DtecSzuDbwsTL2MzBJtvaz6bD8qJSKbcgiPoAR8ukDvu` (the deploy key; the program can still be upgraded on devnet) |
| Deployed in slot | 526019572 |
| Deploy transaction | [`3idy6CHCiFou…`](https://explorer.solana.com/tx/3idy6CHCiFouvUajATAwEtWUzcsRPSdh21WBczhTW2jYmav66qpSowtYmAKnn3nUR6u48PT1iHb7yTwYks5TvEkM?cluster=devnet) |
| Program size | 397,232 bytes (`target/deploy/kekal.so`, account sized to this build, no extra length) |
| `.so` sha256 | `d6c9b2db362dad713d3d831e5d4bda1b9c8aa02b98d9ae161753908aead1305c` |
| Rent held by the program data | 2.0188174 SOL (`solana program show`) |
| Instructions | 20 (IDL published on chain, metadata account `HxZLfy6vPmsjaVL8BdUofcBpwa1qpQHa1QrLwN6PXBpV`) |
| Config account | [`FhGJFYUDC69arLBocgD7ngd824YqYgSo49ivrxL4soRK`](https://explorer.solana.com/address/FhGJFYUDC69arLBocgD7ngd824YqYgSo49ivrxL4soRK?cluster=devnet), created by `init_config` in the same script run as the deploy |
| `init_config` | [`YTRHq3cjCpy7…`](https://explorer.solana.com/tx/YTRHq3cjCpy7mmGuK5ssZRXsvJEJqwrm3xVABonPc1FQDCQks2hYrkHBNgMqzo2y4MrmprR7D6QvcZH2Y2QmFNb?cluster=devnet), slot 526019625, 8,229 CU; `Config.admin` = deploy key (checked by the script) |
| kUSD mint (demo stablecoin) | [`D2bmq7TYt8eVtbydmsKbi26htLtwjCVrJnXA2kdh77oA`](https://explorer.solana.com/address/D2bmq7TYt8eVtbydmsKbi26htLtwjCVrJnXA2kdh77oA?cluster=devnet), 6 decimals, mint authority = deploy key |
| USDC mint (devnet) | [`4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU`](https://explorer.solana.com/address/4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU?cluster=devnet), 6 decimals, address from Circle's [USDC contract addresses](https://developers.circle.com/stablecoins/usdc-contract-addresses) page (Solana Devnet) |
| Leftover buffer accounts | none (`solana program show --buffers`) |

Command: `bash scripts/deploy-program.sh devnet` (deploy, `init_config`, IDL, buffer check). Raw output of the
`init_config` step: [`measured/devnet-init.json`](measured/devnet-init.json).

### On-chain bytes match the local build (25 Nov 2026, 16:05 UTC)

| Source | Executable hash (`solana-verify` 0.5.2) |
|---|---|
| Program on devnet: `solana-verify get-program-hash -u devnet 3dTk2T83xQWAat7iWDjfCzijdCQWhstUxFtwLk8HUo3X` | `2060781a9dc853211621c0aaf1881eeee7afdcb87573496f532886ef4acdf77c` |
| Local build: `solana-verify get-executable-hash target/deploy/kekal.so` | `2060781a9dc853211621c0aaf1881eeee7afdcb87573496f532886ef4acdf77c` |

The two hashes are the same: the program on devnet is the `kekal.so` measured above. That file was built with
`anchor build` (Anchor 1.2.2, pins in [ADR 0001](decisions/0001-toolchain.md)) from program sources last
changed in commit `6bc52fc`. It was not built in the `solana-verify build` container, so a different machine may produce
different bytes from the same source; this check shows the deployed program is this build, not that the build is reproducible.

## Tests (25 Nov 2026, commit `2651d44`, UTC)

At the program deploy, `bash scripts/gerbang-ujian.sh` reported `cargo clippy -D warnings` clean. The counts below were
measured again at commit `2651d44` (web app source unchanged since the deployed image `907dabc`), one suite at a time on a
shared Linux x86-64 host. Times are wall-clock and include start-up.

| Suite | Command | Passed | Time |
|---|---|---|---|
| Program (LiteSVM, 13 test files) | `cargo test -p kekal` (after `anchor build`) | 72 | 76 s |
| SDK | `npx vitest run` in `packages/sdk` | 55 | 3 s |
| Web app | `npx vitest run` in `apps/web` | 258 | 25 s |
| Scripts | `npx vitest run` in `scripts` | 22 | 6 s |
| Keeper | `npx vitest run` in `apps/keeper` | 10 | 5 s |
| Server package (SQLite; 9 Postgres tests skip without a database) | `npx vitest run` in `packages/server` | 14 | 3 s |
| Store on a throwaway Postgres 16 container | `bash scripts/test-postgres.sh` | 19 (9 of them Postgres only) | not timed |
| Deploy scripts | `bash scripts/test/deploy.test.sh` | 9 | not timed |
| Video cut | `pytest scripts/video/test_cut.py` | 11 | 0.05 s |

Browser tests (`bash scripts/e2e.sh`, Playwright 1.65.1, own local validator): 5 tests on Chromium desktop and 5 on WebKit
emulating an iPhone 13, all passing, last full run on 23 Nov 2026 (commit `bd33c97`). The two `/demo` tests also ran against
the public site on devnet on 25 Nov (next sections).

## Paths A to E on devnet

`pnpm --filter @kekal/scripts lifecycle --cluster devnet` ran all five paths in 327 s with the demo shop windows
from `config/app.json` (60 s to answer a claim, 120 s heartbeat; path D uses a 300 s term). Every transaction below is a
link to the public explorer. Raw report: [`measured/devnet-lifecycle.json`](measured/devnet-lifecycle.json).

### Set-up: shared demo shop and the dying shop of path C

| Step | Transaction |
|---|---|
| `heartbeat` | [`uNwjH4kArHrPD5C8…`](https://explorer.solana.com/tx/uNwjH4kArHrPD5C8X5MHzen7Vvy9Bb9pTp2BHFNBauUxYxoPEVEPEFVKr79jg4ZftzSCfsyQEjxRTrFmuVLWpvy?cluster=devnet) |
| `deposit` | [`7ex1TPKkEBux4LSE…`](https://explorer.solana.com/tx/7ex1TPKkEBux4LSEH6Ya14oiFRQhGHN5MXgQCceVaQoqYtRQ1N8LxPogMMjX6qUqU2SH74WthMg6GaWzrU4VDF4?cluster=devnet) |
| `create_shop` | [`3Q3V4J4uU4MmuMjF…`](https://explorer.solana.com/tx/3Q3V4J4uU4MmuMjF24Gwbq3mmj6p941bJwHmBsAGD3e5uDHpFZ2rZe76kBZ64SF3VuN725KouVJ6KAJeJmkky9mg?cluster=devnet) |
| `deposit` | [`5J8TFF3Gv9A1Vd2n…`](https://explorer.solana.com/tx/5J8TFF3Gv9A1Vd2nXEVRuXRKUymcFN7MccbkRZi4jBJw9ennMEbz2he4GdGAD5r5SwzDwEeQ8rESLdoykJbXAxJk?cluster=devnet) |

### A: claim, shop accepts, buyer confirms

| Step | Transaction |
|---|---|
| `issue_warranty` | [`3H2BhpxrX3txWGB6…`](https://explorer.solana.com/tx/3H2BhpxrX3txWGB6sJQoWFJTFfwf9EkXdGaHNkJgrBKBkPgmnuMyKfw2EcniWaPym1bjnPzP5Eaa2v6seNeokXdo?cluster=devnet) |
| `file_claim` | [`AqmN4U3qWNtWxeDU…`](https://explorer.solana.com/tx/AqmN4U3qWNtWxeDU9hXP2EP1vU9WDbjCrpCxxh26HzDsiUBnsPydtGG5s5MY4fSGR9CJE6yRa74b68i7uwuvYiX?cluster=devnet) |
| `respond_claim` | [`3g121deAqsycxwJ2…`](https://explorer.solana.com/tx/3g121deAqsycxwJ2HTdU4wUUurNZKxyHmnoBAiC83BQXvS9F2QtTx1aUm7fe1UYVWP96cmXkg8cn1Z5oUjt8SEcA?cluster=devnet) |
| `confirm_resolved` | [`3ZrGT6Wjvq4fjSdY…`](https://explorer.solana.com/tx/3ZrGT6Wjvq4fjSdYWVgfuRHcjyBd89MgFnXKLbEukHBdFt91taMDJB9tEEWvDyndp5T8mY1nRVneA828xgA78gPz?cluster=devnet) |

### B: claim, shop silent, paid without the shop

| Step | Transaction |
|---|---|
| `issue_warranty` | [`2CU8rLY7qRUeXMCa…`](https://explorer.solana.com/tx/2CU8rLY7qRUeXMCa1pi5Yj3MBekgGMYyVcyDVTCo8ccgzbxHGgkFJkZf99oK3WxRh5vYDtqjCRaSVznkY1AVC9i1?cluster=devnet) |
| `file_claim` | [`3bpbrHSijPrtCqHk…`](https://explorer.solana.com/tx/3bpbrHSijPrtCqHksTLXAjGdAu9HfaQsbMVR8FCfZYweSCtuuTQvTzzwXN1Cx8jGzzGxUefrWXjWfPuiRaAEa8Yt?cluster=devnet) |
| `settle_unanswered` | [`238SqFGjHmgjPAb6…`](https://explorer.solana.com/tx/238SqFGjHmgjPAb6WX8bJz95N3gJt8FZwyYVXfroft5i2zrebW1zNa7BWiJRgjbPo4sAALJq9NvuZvytFok3mVb9?cluster=devnet) |

### C: shop stops its heartbeat, dormant, orphan claim paid

| Step | Transaction |
|---|---|
| `issue_warranty` | [`Fdm94kTgKLQEmR6C…`](https://explorer.solana.com/tx/Fdm94kTgKLQEmR6C6JbRq4YegUibrxDHHwX1Y4J3JvHWfH41yJqNG6Bm1xLaTUnMuMRUneNLwfJY8kqKpJ7MZxw?cluster=devnet) |
| `declare_dormant` | [`4H5xbBJu4dtrF8qb…`](https://explorer.solana.com/tx/4H5xbBJu4dtrF8qbx9pqScBx82XaFQZ5geRafM4hpRgj2SqL3YbfV7wqvn88ywm3MMtaGZzWCmq6ndNRyMsgp4aQ?cluster=devnet) |
| `claim_orphan` | [`45QAVYxnDc39S4rn…`](https://explorer.solana.com/tx/45QAVYxnDc39S4rnPVKbqK5szyzjePkgCF5hR94ftmauBXWZ7Eoi1eQhoUn98zJqjfgRUoHnEMBMiymxVuhvJJ8?cluster=devnet) |

### D: warranty expires, reserve returns to the shop

| Step | Transaction |
|---|---|
| `issue_warranty` | [`43kSywsteAp5baUL…`](https://explorer.solana.com/tx/43kSywsteAp5baULdztWAcycaVYRKCu99pU2puZDQb1FXDzZWZNGXCB72wHpNaSGcuKJQdjFRUZeDTg1jrbxwN8e?cluster=devnet) |
| `release_expired` | [`2Xgy9QzmGyccx1Sk…`](https://explorer.solana.com/tx/2Xgy9QzmGyccx1Skw2NAzsSajkDU8WE4PbfbakYBT9A3nXwVJACzFG6FpmTPKPAyWYE8vbVHtTmDaBXwftBRkUR?cluster=devnet) |

### E: shop rejects, buyer escalates, arbiter rules

| Step | Transaction |
|---|---|
| `issue_warranty` | [`29JXRaktVj5sLNLr…`](https://explorer.solana.com/tx/29JXRaktVj5sLNLrwVsJAnzHC9xddFtSYDeJG5gCWKRJe6HmNV4iyfytLAe2565ws8YNex5anNg4jEnhGq5gp7Fw?cluster=devnet) |
| `file_claim` | [`6iUxi6hBdmYfmHhT…`](https://explorer.solana.com/tx/6iUxi6hBdmYfmHhTmALhfWmZbtW46Wkah3UawYe4ZvDDQMvZQzbDLXetxqEgGYQyjo8KqViDfS4yy2Bjp9YuVFT?cluster=devnet) |
| `respond_claim` | [`5PJW9s2qPSChfiDq…`](https://explorer.solana.com/tx/5PJW9s2qPSChfiDqk3TQ3xXxXVgWxo7p8CpuoYacPTJ4uDXYPFrE2yyJge8pURVvo895F57t1xHMfXq214yKXGFi?cluster=devnet) |
| `escalate` | [`2AKFyqLu64P96qne…`](https://explorer.solana.com/tx/2AKFyqLu64P96qnexQ9DWct7yynvcAQJTgrCVBPwMBaZVd5KYTeu42DM7b6JNjcb3TJ5XgdJTirxv2CR6J8Nsu7c?cluster=devnet) |
| `resolve_dispute` | [`GTtBZ1kNTpnUMfuY…`](https://explorer.solana.com/tx/GTtBZ1kNTpnUMfuYZN2aDZ338yERxE1YcHJRz8MWykxanHHB3KoDEbi2YGJSPWurwmATRTpR8gmo49rkkQxmnHj?cluster=devnet) |

Path C's `issue_warranty` transaction also carries a heartbeat (the dying shop's window is 60 s), so its compute units
include both instructions.

## Live demo on the public site (25 Nov 2026, UTC)

The browser tests for `/demo` ran against [kekal.sasateguh.com/demo](https://kekal.sasateguh.com/demo) on devnet (deploy
tag `907dabc-202611251508`), once on WebKit emulating an iPhone 13 and once on Chromium desktop. Each test clicks the
scene's first button and stops when the page shows the reserve paid to the card made in that browser. No wallet, no
sign-up. Raw numbers: [`measured/live-demo.json`](measured/live-demo.json).

| Path | WebKit, iPhone 13 | Chromium desktop |
|---|---|---|
| B: claim filed, shop silent, paid | 73.9 s | 72.1 s |
| C: shop stops checking in, marked dormant, paid | 75.0 s | 76.8 s |

Most of that time is the demo shop's own windows (60 s to answer a claim; 60 s check-in with no grace), set in
`config/app.json`. Every step on the page links to its devnet transaction. The site reads devnet through three public RPC
endpoints in failover order ([ADR 0023](decisions/0023-live-site-on-devnet.md)).

### Site health and page weight (25 Nov 2026, 17:22 UTC)

Raw numbers: [`measured/live-site.json`](measured/live-site.json).

| Item | Value |
|---|---|
| `GET /api/health` | 200, `ok: true`, cluster devnet, program deployed, store SQLite, no optional integrations switched on |
| Warranty page `/w/<address>` | HTML 59,253 bytes; 10 scripts in the page, 1,005,766 bytes (298,535 bytes gzip), from 1,222,349 (363,070 gzip) before ADR 0025 |

The page signs Solana transactions in the browser (`@solana/web3.js`); since tag `b81f8ec-202611252003` the Anchor client
and the IDL load only when the holder first acts ([ADR 0025](decisions/0025-anchor-on-demand.md)). Measured on 25 Nov
20:06 UTC with `npx tsx scripts/page-weight.ts https://kekal.sasateguh.com /w/<address>` (every `<script src>` in the
served HTML; chunks imported later are not counted). The audit of every page in English and Bahasa Melayu at 390 and
320 px in WebKit (iPhone 13) found no control under 44 px and no text under 4.5:1 contrast after the timeline fix. Since tag `ed170e4-202611251805` the health endpoint also reports `relayerFunded: true` (the fee relayer holds at
least the `web.health.relayerMinSol` in [`config/app.json`](../config/app.json); three reads on 25 Nov 18:07 UTC); the
balance below is read from the cluster.

### Limits on the public site

The limits live in [`config/app.json`](../config/app.json) and are read by the server.

| What | Limit |
|---|---|
| No-wallet demo sessions | 3 per IP per hour, 500 per day overall |
| Dying shops for path C | 3 per IP per hour, 60 per day overall (the rent of three accounts each from the demo shop key; see below) |
| Demo seller and arbiter actions | 30 per IP per hour |
| Fee relayer | 10 per holder per hour, 30 per IP per hour, 2,000 per day overall, 100 new token accounts per day |

## Cost of one demo run (26 Nov 2026, UTC)

Since commit `c11e2ed` a dying shop of path C is funded with the rent of the three accounts its throwaway owner pays for,
and the owner's token account is closed back to the demo shop key ([ADR 0027](decisions/0027-demo-funding.md)).
Before, each run sent the owner a fixed 0.03 SOL and about 0.025 SOL of it stayed on a key nobody holds. Measured on
the live site (tag `81e4226-202611261727`), one run of each path, from the balance changes in the transactions and the
balances read before and after. Raw numbers: [`measured/live-site.json`](measured/live-site.json) (`demoCost`).

| Path | Demo shop key `DmxxbJiD…` | Fee relayer `5iAiugNu…` |
|---|---|---|
| B: claim filed, shop silent, paid | 0.0015948 SOL (balance 17:29 to 17:37, includes the keeper's heartbeats of the demo shop) | 0.0031138 SOL (same window) |
| C: dying shop set up, marked dormant, paid | 0.00525748 SOL (rent 0.00523748 for shop, vault and warranty, plus two fees of 0.00001) | 0.0014984 SOL for `claim_orphan` (holder token account rent and fee) plus 0.000005 for `declare_dormant` |

After the run the throwaway owner of path C holds 0 SOL. `/api/health` divides each key's balance by
`web.health.runCostSol` in [`config/app.json`](../config/app.json) (0.0053 SOL for the demo shop key, path C; 0.0032 SOL
for the fee relayer, path B) and reports `runsLeft`; `deploy/uptime.sh` warns once a day below `web.health.minRuns` (50).
During the path B run the host's own browser test made the public endpoints answer 429 for several minutes, so the keeper
paid out later than the 75 s measured on 25 Nov; the health check now reads both balances in one call every 5 minutes.

## Compute units per instruction (devnet, from the transactions above)

| Instruction | Transactions | Compute units |
|---|---|---|
| `heartbeat` | 1 | 5,124 |
| `deposit` | 2 | 10,264 to 10,266 |
| `create_shop` | 1 | 27,577 |
| `issue_warranty` | 5 | 14,206 to 22,330 |
| `file_claim` | 3 | 14,604 to 16,104 |
| `respond_claim` | 2 | 7,688 to 7,691 |
| `confirm_resolved` | 1 | 7,134 |
| `settle_unanswered` | 1 | 38,056 |
| `release_expired` | 1 | 5,041 |
| `escalate` | 1 | 7,124 |
| `resolve_dispute` | 1 | 40,398 |
| `declare_dormant` | 1 | 3,272 |
| `claim_orphan` | 1 | 47,144 |
| `init_config` | 1 | 8,229 |

Command: `pnpm --filter @kekal/scripts measure-cu --cluster devnet --report <lifecycle report>`, which reads
`computeUnitsConsumed` from each transaction. Raw output: [`measured/devnet-cu.json`](measured/devnet-cu.json).

## Devnet SOL

| When | Deploy key balance |
|---|---|
| Before the deploy | 10 SOL |
| After deploy, `init_config`, kUSD mint and on-chain IDL | 7.948636125 SOL |
| After sending 0.6 SOL to the demo shop key, 0.5 to the fee relayer and 0.1 to the arbiter | 6.748621125 SOL |
| After two lifecycle runs (the first stopped on the public endpoint's rate limit; fresh dying-shop owners, token accounts, minting) | 6.684105805 SOL |
| After the showcase shop (`seed-demo`, 0.05 SOL to its owner), a third lifecycle run for `/contoh`, and sending 2 SOL to the fee relayer and 1 SOL to the demo shop key before the site went live | 3.601068925 SOL (relayer 2.46, demo shop key 1.51, after the four live demo runs) |
| 26 Nov 17:50 UTC, after sending 1 SOL to the demo shop key (`qu5z5iT3…`) | 2.601063925 SOL (demo shop key 2.457, fee relayer 2.452) |

Balances read again at 17:22 UTC the same day were unchanged: fee relayer `5iAiugNu…` 2.46 SOL, demo shop key `DmxxbJiD…`
1.51 SOL, arbiter 0.1 SOL ([`measured/live-site.json`](measured/live-site.json)).

## Demo video (28 Nov 2026)

The fourth cut of the demo video ([ADR 0035](decisions/0035-video-cut-v3b.md)) replaces the 135.17 s second cut measured on
25 Nov. Measured on the finished file on 28 Nov 2026 at 07:10 UTC:

| Check | Command | Result |
|---|---|---|
| Length | `ffprobe -show_entries format=duration` | 100.27 s (audio stream 100.26 s) |
| Loudness | `ffmpeg -af ebur128=peak=true` | -16.9 LUFS integrated, true peak -1.9 dBFS |
| Mean and peak level | `ffmpeg -af volumedetect` | -18.1 dB mean, -2.0 dB max |
| Video cut tests | `pytest scripts/video/test_cut.py` | 22 passed, 0.05 s |

The narration of this cut was a stock synthetic voice; the published video is the 29 Nov cut below.

## Demo video (29 Nov 2026)

The same cut read by an AI clone of the builder's voice, retimed to its lines, with a music bed
([ADR 0036](decisions/0036-narration-builder-voice-clone.md)). Published unlisted: https://youtu.be/e6nSit_1D44. Measured on the finished file:

| Check | Command | Result |
|---|---|---|
| Length | `ffprobe -show_entries format=duration` | 93.3 s (audio stream 93.3 s) |
| Loudness | `ffmpeg -af ebur128=peak=true` | -16.7 LUFS integrated, true peak -1.9 dBFS |
| Music under the voice | music stem alone vs narration alone, `ebur128` | music stem -37.4 LUFS against narration -17.5 LUFS (19.9 dB lower, ducked under speech); -29 to -30 dB mean in the gaps between lines, about 12 dB under the voice |
| Longest stretch without narration | `cut.silences` on the cut file | 2.82 s; 19% of the video, with the music bed under it |
| Each narration line heard back | ElevenLabs Scribe transcript vs script | 12 of 12 match (one line generated again) |
| Video cut tests | `pytest scripts/video/test_cut.py` | 22 passed, 0.06 s |

## Demo video, cut 5 (29 Nov 2026)

Cut 4 with two scenes added after the public shop page: a claim spoken in Malay on the live site (Say the fault) and the
warranty card read aloud by the site's own ElevenLabs stock voice (Listen), filmed on the live devnet site. The cut file
is [`scripts/video/demo-cut.json`](../scripts/video/demo-cut.json). Published unlisted: https://youtu.be/7LOC3vipAxU, with English subtitles. It
replaces the 29 Nov cut 4 link. Measured on the finished file:

| Check | Command | Result |
|---|---|---|
| Length | `ffprobe -show_entries format=duration` | 105.6 s (video stream 105.5 s), under the 3-minute limit |
| Loudness | `ffmpeg -af ebur128=peak=true` | -16.6 LUFS integrated, true peak -1.9 dBFS |
| Published copy | `yt-dlp --print duration,availability` | 106 s, unlisted, plays signed out |
| Video cut tests | `pytest scripts/video/test_cut.py` | 22 passed, 0.04 s |

## Native Seeker app (29 Nov 2026)

`apps/seeker` (ADR 0041), release build signed with the release key (certificate SHA-256
`09:55:90:63:08:C1:63:57:EA:3B:7A:F9:E1:75:D6:BB:72:1B:66:40:75:56:FA:BA:A7:DD:8F:84:BE:EE:4F:0A`, checked with
`apksigner verify --print-certs`), installed on an Android 14 (API 34, x86_64) emulator with the Mobile Wallet Adapter
Fake Wallet v2.2.1 (`fakewallet-v1-debug.apk` from the mobile-wallet-adapter release), against the live site:

| Step | Result |
|---|---|
| Connect with Seeker | the Fake Wallet opens its authorize screen naming Kekal, `https://kekal.sasateguh.com`, cluster devnet |
| App identity | "Verification failed" before the package was in `/.well-known/assetlinks.json`; "Verification successful" after deploy `2236b5d-202611290518`; Google's Digital Asset Links API lists both packages |
| Sign in to Kekal | the wallet signs the site's one-time challenge; `POST /api/session` accepts the signature and the app shows "Signed in as …" |
| Shop board | a fresh wallet gets "This wallet has no Kekal shop yet" from `GET /api/shop/<owner>` |
| Recording | 60 s, on [release v0.3.0](https://github.com/aimanmalib/kekal/releases/tag/v0.3.0) (`kekal-seeker-wallet-flow.mp4`) |

Not measured: a Seeker or another real phone.

## Public shop page (27 Nov 2026, UTC)

Measured on the live site after deploy `93d656a-202611271621`, showcase shop owner
`HL5rXKX63SEPURLxuWhjvwZFjuiEamqFsdRciqGaMhm8` (shop account `6h8WUpw7…`).

| Check | Result |
|-------|--------|
| `GET /kedai/HL5rXKX6…` (English) and `?lang=ms` | 200, `<html lang="ms">` for the second |
| Figures shown | 75.00 kUSD locked, 125.00 kUSD free, 3 live warranties of 3 issued, 0.00 kUSD paid, windows 7 / 21 / 14 / 30 / 14 days |
| Explorer links in the page | shop account, vault, mint, arbiter, owner and program addresses |
| `GET /kedai/notanaddress`, `GET /kedai/<program id>` (no shop) | 404, 404 |
| Response time, cached read (`curl -w %{time_total}`) | 0.16 to 0.36 s |
| WebKit iPhone 13 at 390 and 320 px, English and Malay, after scrolling with technical details open | `scrollWidth` = `clientWidth` in all four |

## Concurrent readers (27 Nov 2026, UTC)

Measured once on the live site after deploy `cd37d93-202611271856` (ADR 0033). Before the change, eight
simultaneous reads of one warranty were answered 502 (the public RPC endpoints rate limited them) and a `/demo` run
whose read after "Send the claim" failed showed the claim form again.

| Check | Before | After |
|-------|--------|-------|
| RPC calls per warranty read (from the code; unit tests count them on a fake RPC) | 7, plus one `getTransaction` per recent step, on every read | 2 on a repeat read (`getMultipleAccounts`, `getSignaturesForAddress`); a read reused within 2 s costs none |
| 8 simultaneous `GET /api/warranty/JcAknYgu…` at 18:57:26 | 502 | 8 × 200, each 2.17 s (one shared read) |
| RPC keeps answering 429 | 502, `/demo` back to the claim form | 503 with `Retry-After: 3`; `/demo` says it is checking and reads again after 1, 2, 4, 8 s |
| Two demo runs at the same time, 18:57:34 to 18:58:52 | path B stopped after "Send the claim" | path B (WebKit, iPhone 13, English): paid, first click to paid 68.7 s; path C (Chromium, Malay): paid, 71.6 s |

After both runs `/api/health` answered `ok: true`, `relayerFunded: true`, runs left 455 (demo seller) and 755 (relayer).

## Voice (29 Nov 2026)

ElevenLabs on the live site ([ADR 0038](decisions/0038-voice-elevenlabs.md)), measured with `curl` and the browser tests
against kekal.sasateguh.com after the deploys of `fd1e3a5`, `688b583` and `fb0cdc9`. `<pda>` is a devnet warranty that was
paid out in the demo.

| Check | Command | Result |
|---|---|---|
| Voice switched on | `curl /api/health` | `features: ["supabase", "elevenlabs"]` |
| Card read aloud, first request | `curl /api/warranty/<pda>/voice?lang=ms` | 200 in 1.96 s, 71.5 KB MP3, 8.9 s of speech, `x-voice-cache: miss` |
| The same, again | same command | 200 in 0.09 s, `x-voice-cache: hit` (no new generation) |
| Header values since 29 Nov (ADR 0043) | `x-voice-cache` | `hit` (disk), `storage` (Supabase Storage, written back to disk), `miss` (generated, then uploaded) |
| Supabase Storage on the live site, deploy `d5a4ea3-202611290624` | disk cache emptied, `curl` the same card three times | `miss` in 4.5 s (generated, uploaded); disk emptied again: `storage` in 1.3 s; then `hit` in 0.11 s |
| What the voice says, heard back | ElevenLabs speech to text (Scribe) on the MP3 the site served | MS: "Waranti anda untuk penyaman udara 1.5 HP dipasang. Dibayar, kedai tidak menjawab. 25 QSD telah dibayar kepada kad ini." EN: "Your warranty for air conditioner 1.5 HP installed, paid. The shop went silent. 25K USD has been paid to this card." |
| Token symbol | the symbol was heard as "QSD" / "25K USD", so the text now says the amount in words (`fb0cdc9`); heard back | "... dibayar kepada kad ini 25 dolar ujian." |
| Spoken claim | `curl -F audio=@claim.mp3 -F lang=ms /api/warranty/<pda>/voice/claim` | 200 in 2.16 s, text returned: "Aircond saya tak sejuk langsung sejak semalam dan ada air menitis dari unit dalam rumah." (the spoken sentence, apart from one comma) |
| Demo with voice on | `demo.spec.ts` path B, WebKit iPhone 13, live site | 1 passed, first click to paid 72.1 s; "Listen" shown under the paid card |
| Microphone allowed for this site only | `curl -I /` | `permissions-policy: camera=(), microphone=(self), geolocation=()` |
| Tests | `vitest run` in `apps/web` | 34 files, 307 tests passed (voice: narration EN/MS, cache, limits, speech to text request) |

The spoken claim was tested with speech made by text to speech, not a human recording: it shows the pipeline works end
to end, not how well it hears every accent.

## Store on Supabase (29 Nov 2026)

The live web app and keeper moved from SQLite to Supabase Postgres ([ADR 0039](decisions/0039-supabase-store-live.md)).

| Check | Command | Result |
|---|---|---|
| Tables | the app's own migrations against the Supabase database | 4 applied: `0001_init`, `0002_session_nonces`, `0003_demo_sessions`, `0004_row_level_security.pg` |
| Rows copied | SQLite snapshot (`VACUUM INTO`) into Postgres, before the switch and again after it | `warranty_meta` 31 = 31, `demo_sessions` 26 = 26, `counters` 79 = 79, `config` 1 = 1, other tables empty on both sides |
| Store in use | `curl /api/health` | `dataBackend: "supabase"`, keeper heartbeat sent right after the switch |
| Pages | `curl -w %{time_total}` | `/` 1.17 s, `/demo` 0.73 s, `/contoh` 0.11 s, `/semak` 0.10 s, `/kedai` 0.18 s, `/w/<pda>` 2.34 s (first read, with RPC calls), `/api/warranty/<pda>` 1.12 s |
| Live demo on the new store | `demo.spec.ts` path B, WebKit iPhone 13 | 1 passed, first click to paid 71.4 s; its rows are in Postgres (`warranty_meta` 32, `demo_sessions` 27) |

## Invariant random walks (28 Nov 2026, commit `219104c`, UTC)

The seeded random walks of `programs/kekal/tests/test_invariants.rs` check invariants I1 to I9 after every step and send
adversarial transactions that must fail and change nothing ([ADR 0037](decisions/0037-invariant-random-walks.md)). CI runs
them at the default size. The long run used the same debug build on the shared Linux x86-64 host, two threads at
`nice 10`, with no new walk started after 1,080 s; its seeds are the four defaults, then seeds drawn from a fixed
generator, and any walk replays alone with `KEKAL_FUZZ_SEED=<seed> KEKAL_FUZZ_STEPS=<steps>`. Raw output:
[`measured/invariant-walks.txt`](measured/invariant-walks.txt).

Long run, 23:37:41 to 23:55:49 UTC:

`KEKAL_FUZZ_SEEDS=5000 KEKAL_FUZZ_STEPS=300 KEKAL_FUZZ_THREADS=2 KEKAL_FUZZ_SECS=1080 nice -n 10 cargo test -p kekal --test test_invariants invariants_hold -- --nocapture`

| Item | Default size (in `cargo test -p kekal`) | Long run |
|---|---|---|
| Walks x steps | 4 x 200 = 800 steps | 347 x 300 = 104,100 steps |
| Honest transactions accepted / refused by the program | 243 / 269 | 29,860 / 30,751 |
| Reserves paid out / released / shops declared dormant | 11 / 6 / 6 | 1,736 / 937 / 682 |
| Tokens sent straight to a vault (never in the books) | 33 | 3,811 |
| Adversarial transactions, all refused with no account changed but the fee payer's lamports | 132 (55 wrong signer, 64 wrong account, 13 above the free balance) | 15,555 (7,005 wrong signer, 6,824 wrong account, 1,726 above the free balance) |
| Of those, with an honest twin that would have passed at that moment | 119 | 13,792 |
| Instructions attacked that way | 13 | 17 |
| Status edges taken (warranty, claim, shop) | 6/6, 10/15, 1/1 | 6/6, 15/15, 1/1 |
| Invariant violations | 0 | 0 |
| Time | 20.1 s | 1,087.5 s wall, 2,068 s CPU |

The rarest edges in the long run were the orphan payouts of a claim the shop had already answered: Accepted -> Paid
orphan 2, Rejected -> Paid orphan 3, Disputed -> Paid orphan 5. `cargo test -p kekal` at this commit: 73 passed (the 72
of 25 Nov plus `planted_faults_are_caught`, which plants eight faults the checks must catch). The walks before ADR 0037
took 18.3 s at the default size, measured on the same host an hour earlier under a different load.

The first long run, at commit `a1b7999`, stopped after 173 s at seed 6008899021653247657, step 85: the arbiter's
`resolve_dispute` dismissing a dispute went through with the payout holder swapped for a stranger. Nothing was paid; that
path does not read the payout accounts and only creates the token account they name, with the payer's rent. The walk
expected too much, not the program: commit `219104c` stops swapping payout accounts on that path, and the same seed passes
(recorded in [SECURITY.md](SECURITY.md)).
