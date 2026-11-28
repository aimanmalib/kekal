# ADR 0037: Invariant random walks: conservation, payouts, status edges and adversarial steps

- Status: accepted
- Date: 2026-11-29

## Context

The random walks of [ADR 0005](0005-property-and-attack-tests.md) check each shop's books (I1 to I3) and four actions by
a stranger (I4). They do not see tokens or lamports appear elsewhere, which holder a reserve went to, whether a status
change was allowed and due, whether the shop's counters drift, or a wrong signer or account on the other privileged
instructions. Their size was fixed in the source, and a failure did not name the seed and step to replay.

## Decision

- **After every step the test snapshots every account in the LiteSVM world** (sysvars excluded) and also checks:
  - **I5 conservation**: the sum of every token account of the mint never changes; each vault holds exactly
    `free + locked` plus tokens sent to it directly, which never enter the books; lamports only leave signers, and the
    world's total falls by exactly the fee.
  - **I6 payouts**: each warranty pays its reserve once, in full, to the holder of record at that time.
  - **I7 status edges**: statuses move only along a table read from the handlers (`tests/common/rules.rs`: 6 warranty,
    15 claim, 1 shop edges), by the instruction sent, on the account it targeted, and reserves move only once due; fixed
    fields never change; a warranty has at most one open claim.
  - **I8 counters**: the shop's counters and free balance match its warranties and a model of deposits and withdrawals.
  - **I9 locked reserve**: a withdrawal above the free balance always fails.
- **I4 covers every privileged instruction.** About one step in six has another actor sign in place of the owner,
  holder, arbiter or admin, or swaps one account the program ties to the others for one of the same kind. It must fail
  and change no account but the fee payer's lamports, by the fee. The honest twin is simulated first and the walk prefers
  attacks whose twin would pass, so a refusal comes from the access check, not a deadline. Payout accounts are not
  swapped when a dispute is dismissed: that path pays nothing and does not read them (the first long run stopped on it;
  see [SECURITY.md](../SECURITY.md)).
- **Honest steps look for work**: three times in four a claim action targets a claim in the state and window where it
  applies, and `declare_dormant` a lapsed shop. Each walk draws its shops' windows within the config limits.
- **Size from the environment** (`KEKAL_FUZZ_SEEDS`, `_STEPS`, `_SEED`, `_THREADS`, `_SECS`); unset, the same 4 seeds x
  200 steps on one thread, so CI time stays about the same. A violation prints its seed, step and replay command.
- **Floors and a test of the checks**: the default run must take every warranty and shop edge, at least 10 claim edges
  and a live attack of each kind; `planted_faults_are_caught` plants eight faults and each must trip the invariant named.

## Consequences

- A payout to the wrong holder or twice, a reserve moved early, a drifting counter, tokens sent to a vault entering the
  books, or a privileged instruction accepting a wrong signer or account now fails the walk.
- `rules.rs` restates the program's rules; changing those rules means changing it too.
- LiteSVM burns the whole fee, so the lamport check describes the test world, not a validator.
- Long runs are made by hand; the measured one is in [MEASURED.md](../MEASURED.md). Undo: revert the commits.
