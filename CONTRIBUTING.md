# Contributing

Thanks for helping. Kekal holds money that is owed to warranty buyers, so changes to the program's payout rules get
extra scrutiny.

## Set up

Rust, the Solana CLI (Agave) 4.3.2, Anchor 1.2.2 (via `avm`), Node 22.12 or later and pnpm. The exact versions are pinned
in [ADR 0001](docs/decisions/0001-toolchain.md) and `rust-toolchain.toml`.

```sh
anchor build                                    # program and IDL
cargo test -p kekal                             # program tests in LiteSVM
pnpm install --frozen-lockfile && pnpm test     # SDK, server, keeper, script and web tests
pnpm lint && pnpm typecheck
bash scripts/localnet.sh                        # paths A to E on a throwaway local validator
```

## Before you open a pull request

- A change to the program (`programs/kekal`) needs `anchor build`, then `scripts/sync-idl.sh`, and a program test that
  fails without your change.
- Every state must keep an exit that needs no signature from the shop or the buyer. Read
  [`docs/SECURITY.md`](docs/SECURITY.md) first.
- User-facing text goes in `locales/en.json` and `locales/ms.json`, in English and Malay with the same keys. Values
  (cluster, windows, ports) go in `config/`.
- A decision others will need goes in a short ADR in `docs/decisions/` with one line in
  [`docs/DECISIONS.md`](docs/DECISIONS.md).
- One topic per pull request; describe how you tested it.

## Reporting security issues

Please don't open a public issue. Use
[private vulnerability reporting](https://github.com/aimanmalib/kekal/security/advisories/new).

By contributing you agree that your contribution is licensed under the [MIT License](LICENSE) and that you follow
the [Code of Conduct](CODE_OF_CONDUCT.md).
