//! The random walks' own record of shops and warranties, and the invariants checked against the
//! chain after every step (I1 to I9; see `test_invariants.rs` and ADR 0037).

use anchor_lang::prelude::Pubkey;
use kekal::{warranty_status as ws, Claim, Shop, Warranty};
use solana_keypair::Keypair;
use solana_signer::Signer;

use super::*;

/// Tokens `shop_with_windows` gives each owner, and the stranger's own token account.
pub const OWNER_TOKENS: u64 = 1_000_000_000;
pub const STRANGER_TOKENS: u64 = 1_000_000;

pub struct ShopActor {
    pub owner: Keypair,
    pub owner_token: Pubkey,
    pub key: Pubkey,
    pub vault: Pubkey,
    /// The record at creation; the fields that never change are compared with it.
    pub first: Shop,
    pub issued_reserve: u64,
    /// Model: deposits - withdrawals - reserves issued + reserves released.
    pub free: u64,
    /// Model: deposits - withdrawals, out of the owner's token account.
    pub moved_in: u64,
    /// Tokens sent straight to the vault by someone else; they never enter the books.
    pub donated: u64,
}

pub struct WarrantyActor {
    pub shop: usize,
    pub key: Pubkey,
    pub holder: Keypair,
    /// Every holder of record and its token account for the mint, the current one last.
    pub holders: Vec<(Pubkey, Pubkey)>,
    pub first: Warranty,
    pub status: u8,
    /// Address and last seen status of each claim.
    pub claims: Vec<(Pubkey, u8)>,
}

/// What a successful transaction changes in the model.
pub enum Effect {
    None,
    /// Warranty address, holder, reserve and term.
    Issue(Pubkey, Keypair, u64, i64),
    Deposit(u64),
    Withdraw(u64),
    Release,
    Transfer(Keypair),
    Donate(u64),
}

/// The transaction a step sent, with the shop and warranty it was aimed at.
pub struct StepTx {
    pub sent: Sent,
    pub shop: usize,
    pub warranty: Option<usize>,
}

pub struct Model {
    pub shops: Vec<ShopActor>,
    pub warranties: Vec<WarrantyActor>,
    pub mint: Pubkey,
    /// A second mint nobody holds, used as a wrong account.
    pub fake_mint: Pubkey,
    pub stranger_token: Pubkey,
    /// Sum of every token account of the mint at the start.
    pub tokens: u128,
}

impl Model {
    /// Indexes of warranties whose status (as of the last check) is in `wanted`.
    pub fn with_status(&self, wanted: &[u8]) -> Vec<usize> {
        let all = 0..self.warranties.len();
        all.filter(|&i| wanted.contains(&self.warranties[i].status))
            .collect()
    }

    /// The open claim of a Claimed warranty is always its newest one (checked by I7).
    pub fn open_claim(&self, i: usize) -> Pubkey {
        let last = self.warranties[i].claims.last();
        last.expect("a Claimed warranty has a claim").0
    }

    /// Updates the model after a successful transaction aimed at shop `s` and warranty `w`.
    pub fn apply(
        &mut self,
        env: &Env,
        now: i64,
        s: usize,
        w: Option<usize>,
        effect: Effect,
        tally: &mut Tally,
    ) {
        let shop = &mut self.shops[s];
        match effect {
            Effect::None => {}
            Effect::Issue(key, holder, reserve, term) => {
                let free = shop.free.checked_sub(reserve);
                shop.free = free.expect("I8: issued above the free balance");
                shop.issued_reserve += reserve;
                let first: Warranty = env.load(&key);
                let signed = (shop.key, holder.pubkey(), reserve, now, now + term);
                let got = (
                    first.shop,
                    first.holder,
                    first.reserve,
                    first.issued_at,
                    first.expires_at,
                );
                assert_eq!(
                    got, signed,
                    "I7: the warranty records what the owner signed"
                );
                let holders = vec![(holder.pubkey(), ata(&holder.pubkey(), &self.mint))];
                self.warranties.push(WarrantyActor {
                    shop: s,
                    key,
                    holder,
                    holders,
                    first,
                    status: NEW,
                    claims: Vec::new(),
                });
            }
            Effect::Deposit(amount) => {
                shop.free += amount;
                shop.moved_in += amount;
            }
            Effect::Withdraw(amount) => {
                let free = shop.free;
                assert!(
                    amount <= free,
                    "I9: withdrew {amount} of a free balance of {free}"
                );
                shop.free -= amount;
                shop.moved_in -= amount;
            }
            Effect::Release => shop.free += self.warranties[w.unwrap()].first.reserve,
            Effect::Transfer(next) => {
                let a = &mut self.warranties[w.unwrap()];
                a.holders
                    .push((next.pubkey(), ata(&next.pubkey(), &self.mint)));
                a.holder = next;
            }
            Effect::Donate(amount) => {
                shop.donated += amount;
                tally.donations += 1;
            }
        }
    }

    /// Every invariant, from the accounts before and after a step at time `now`.
    pub fn check(
        &mut self,
        now: i64,
        before: &World,
        after: &World,
        tx: Option<&StepTx>,
        tally: &mut Tally,
    ) {
        self.conservation(before, after, tx);
        let done = tx.filter(|t| t.sent.ok);
        let ix = done.map_or("", |t| t.sent.name);
        self.check_shops(now, before, after, ix, done.map(|t| t.shop), tally);
        let target = done.and_then(|t| t.warranty);
        self.check_warranties(now, before, after, ix, target, tally);
    }

    /// I5: no token is created or lost anywhere in the world, and SOL only leaves signers: the
    /// world's lamports fall by exactly the fee. A refused transaction (I4) changes nothing but
    /// its fee payer's lamports, by the fee.
    fn conservation(&self, before: &World, after: &World, tx: Option<&StepTx>) {
        let total = after.token_total(&self.mint);
        assert_eq!(total, self.tokens, "I5: tokens created or lost");
        assert_eq!(
            after.token_total(&self.fake_mint),
            0,
            "I5: tokens of another mint"
        );
        let burned = before.lamports() as i128 - after.lamports() as i128;
        let changed = before.changed(after);
        let Some(StepTx { sent: t, .. }) = tx else {
            assert!(
                changed.is_empty(),
                "I5: accounts changed without a transaction: {changed:?}"
            );
            return;
        };
        if t.ok {
            assert_eq!(
                burned, t.fee as i128,
                "I5: {} created or lost lamports",
                t.name
            );
            for k in changed {
                let lost = after.lamports_of(&k) < before.lamports_of(&k);
                assert!(
                    !lost || t.signers.contains(&k),
                    "I5: {} took lamports from {k}",
                    t.name
                );
            }
            return;
        }
        for k in changed {
            let fee_only = match (before.0.get(&k), after.0.get(&k)) {
                (Some(b), Some(a)) => {
                    let same = (a.owner, a.len, &a.data) == (b.owner, b.len, &b.data);
                    let fee = b.lamports.checked_sub(a.lamports) == Some(t.fee);
                    k == t.signers[0] && same && fee
                }
                _ => false,
            };
            assert!(fee_only, "I4: refused {} changed {k}\n{}", t.name, t.logs);
        }
    }

    /// I1 to I3 and I8 per shop, I5 per token account, and the shop status edge (I7).
    fn check_shops(
        &mut self,
        now: i64,
        before: &World,
        after: &World,
        ix: &str,
        target: Option<usize>,
        tally: &mut Tally,
    ) {
        let ws_now: Vec<Warranty> = self.warranties.iter().map(|w| after.load(&w.key)).collect();
        for (s, a) in self.shops.iter().enumerate() {
            let shop: Shop = after.load(&a.key);
            let prev: Shop = before.load(&a.key);
            let vault = after.tokens(&a.vault);
            let mine = ws_now
                .iter()
                .zip(&self.warranties)
                .filter(|(_, m)| m.shop == s);
            let (mut live, mut active, mut claimed, mut n) = (0, 0u32, 0u32, 0u64);
            let (mut paid_n, mut paid, mut released) = (0u64, 0, 0);
            for (w, _) in mine {
                n += 1;
                match w.status {
                    ws::ACTIVE | ws::CLAIMED => {
                        live += w.reserve;
                        active += 1;
                        claimed += u32::from(w.status == ws::CLAIMED);
                    }
                    ws::PAID_OUT => (paid_n, paid) = (paid_n + 1, paid + w.reserve),
                    _ => released += w.reserve,
                }
            }
            // I1: the vault always covers the books.
            assert!(vault >= shop.free_balance + shop.locked_balance, "I1");
            // I2: locked equals the reserves of Active and Claimed warranties.
            assert_eq!(shop.locked_balance, live, "I2");
            // I3 (books): every issued reserve is still locked, or left exactly once.
            let left = shop.locked_balance + shop.paid_amount + shop.released_amount;
            assert_eq!(a.issued_reserve, left, "I3 books");
            // I5: the vault holds the books plus what was sent to it directly, nothing else.
            let books = shop.free_balance + shop.locked_balance + a.donated;
            assert_eq!(vault, books, "I5: vault of shop {s}");
            let owner_tokens = after.tokens(&a.owner_token);
            assert_eq!(
                owner_tokens,
                OWNER_TOKENS - a.moved_in,
                "I5: owner tokens of shop {s}"
            );
            // I8: the counters and amounts match the warranties and the model.
            let counts = (
                shop.active_warranties,
                shop.open_claims,
                shop.issued,
                shop.next_warranty_id,
            );
            assert_eq!(counts, (active, claimed, n, n), "I8: counters of shop {s}");
            let books = (
                shop.paid_count,
                shop.paid_amount,
                shop.released_amount,
                shop.free_balance,
            );
            assert_eq!(
                books,
                (paid_n, paid, released, a.free),
                "I8: books of shop {s}"
            );
            // I7: fixed fields never change; the only status edge is Active -> Dormant, on time.
            let fixed = shop_fixed(&shop) == shop_fixed(&a.first);
            assert!(fixed, "I7: shop {s} changed a field fixed at creation");
            if shop.status == prev.status {
                assert_eq!(
                    shop.dormant_at, prev.dormant_at,
                    "I7: dormant_at of shop {s} moved"
                );
                continue;
            }
            let e = edge(SHOP_EDGES, "shop", prev.status, shop.status, ix);
            assert_eq!(
                target,
                Some(s),
                "I7: shop {s} changed by an instruction aimed elsewhere"
            );
            let deadline = prev.last_seen + prev.heartbeat_secs + prev.grace_secs;
            assert!(
                now > deadline,
                "I7: shop {s} declared dormant before {deadline}"
            );
            assert_eq!(
                shop.dormant_at, now,
                "I7: dormant_at is the declaration time"
            );
            tally.took(2, e, 1);
            tally.dormant += 1;
        }
        let sent: u64 = self.shops.iter().map(|a| a.donated).sum();
        let left = after.tokens(&self.stranger_token);
        assert_eq!(left, STRANGER_TOKENS - sent, "I5: stranger's tokens");
    }

    /// I6 payouts and holders, I7 status edges, fixed fields and claims, per warranty.
    fn check_warranties(
        &mut self,
        now: i64,
        before: &World,
        after: &World,
        ix: &str,
        target: Option<usize>,
        tally: &mut Tally,
    ) {
        let max_claims = usize::from(limits().max_claims_per_warranty);
        for i in 0..self.warranties.len() {
            let m = &self.warranties[i];
            let w: Warranty = after.load(&m.key);
            let fixed = warranty_fixed(&w) == warranty_fixed(&m.first);
            assert!(fixed, "I7: warranty {i} changed a field fixed at issue");
            let holder = m.holder.pubkey();
            assert_eq!(
                w.holder, holder,
                "I6: holder of warranty {i} moved without its holder"
            );
            if w.status != m.status {
                let e = edge(WARRANTY_EDGES, "warranty", m.status, w.status, ix);
                let aimed = m.status == NEW || target == Some(i);
                assert!(aimed, "I7: warranty {i} changed by {ix} aimed at another");
                if m.status != NEW {
                    let shop: Shop = before.load(&self.shops[m.shop].key);
                    let claimed = m.status == ws::CLAIMED;
                    let open = claimed.then(|| before.load::<Claim>(&self.open_claim(i)));
                    assert_due(ix, now, &w, open.as_ref(), &shop);
                }
                tally.paid += usize::from(w.status == ws::PAID_OUT);
                tally.released += usize::from(w.status == ws::RELEASED);
                tally.took(0, e, 1);
                self.warranties[i].status = w.status;
            }
            let count = usize::from(w.claim_count);
            let m = &mut self.warranties[i];
            let grew = count <= max_claims && count >= m.claims.len();
            assert!(grew, "I7: claim count of warranty {i}");
            while m.claims.len() < count {
                m.claims
                    .push((claim_pda(&m.key, m.claims.len() as u16), NEW));
            }
            for (idx, (key, last)) in m.claims.iter_mut().enumerate() {
                let c: Claim = after.load(key);
                let record = (c.warranty, usize::from(c.index));
                assert_eq!(record, (m.key, idx), "I7: claim record of warranty {i}");
                if c.status != *last {
                    tally.took(1, edge(CLAIM_EDGES, "claim", *last, c.status, ix), 1);
                    let aimed = target == Some(i);
                    assert!(
                        aimed,
                        "I7: claim of warranty {i} changed by {ix} aimed at another"
                    );
                    *last = c.status;
                }
                // At most one open claim per warranty: the newest, while the warranty is Claimed.
                let open = idx + 1 == count && w.status == ws::CLAIMED;
                assert_eq!(
                    claim_open(c.status),
                    open,
                    "I7: open claims of warranty {i}"
                );
            }
            if w.status == ws::CLAIMED {
                let newest = usize::from(w.open_claim) + 1 == count;
                assert!(newest, "I7: open_claim of warranty {i}");
            }
            // I6: each warranty pays its reserve once, in full, to the holder of record at the
            // time; earlier holders get nothing.
            let got: Vec<u64> = m.holders.iter().map(|(_, a)| after.tokens(a)).collect();
            let (last, earlier) = got.split_last().unwrap();
            let none = earlier.iter().all(|&g| g == 0);
            assert!(none, "I6: an earlier holder of warranty {i} was paid");
            let due = if w.status == ws::PAID_OUT {
                w.reserve
            } else {
                0
            };
            assert_eq!(
                *last, due,
                "I6: holder of warranty {i} holds {last}, owed {due}"
            );
        }
    }
}
