//! Seeded random walks over the program's instructions, checking invariants I1 to I9 after every
//! step. About one step in six is adversarial (I4, I9): it must fail and change nothing but the fee
//! payer's balance. Size and replay: `KEKAL_FUZZ_SEEDS`, `KEKAL_FUZZ_STEPS`, `KEKAL_FUZZ_SEED`,
//! `KEKAL_FUZZ_THREADS`, `KEKAL_FUZZ_SECS` (`common::walk::FuzzConfig`); a violation prints its
//! seed, its step and the command that replays it.

mod common;

use std::panic::{catch_unwind, AssertUnwindSafe};
use std::time::Instant;

use anchor_lang::prelude::Pubkey;
use anchor_lang::solana_program::instruction::Instruction;
use anchor_spl::{associated_token, token::spl_token};
use common::*;
use kekal::{claim_status as cs, shop_status, warranty_status as ws};
use kekal::{Claim, IssueParams, Shop, ShopWindows, Warranty};
use solana_keypair::Keypair;
use solana_signer::Signer;

const SHOPS: usize = 3;
/// First deposit into each shop.
const FIRST_DEPOSIT: u64 = 5_000;

/// Honest instructions. `HONEST` lists each as many times as its weight in the walk; Heartbeat
/// also covers `update_shop_profile`.
#[derive(Clone, Copy, PartialEq, Debug)]
enum Kind {
    Issue,
    Deposit,
    Withdraw,
    Heartbeat,
    Dormant,
    File,
    Respond,
    Confirm,
    Escalate,
    Resolve,
    Unanswered,
    StaleDispute,
    CloseStale,
    Orphan,
    Release,
    Transfer,
}
use Kind::*;

#[rustfmt::skip]
const HONEST: [Kind; 20] = [
    Issue, Issue, Deposit, Withdraw, Heartbeat, Dormant, File, File, Respond, Respond, Confirm,
    Escalate, Escalate, Resolve, Unanswered, StaleDispute, CloseStale, Orphan, Release, Transfer,
];

/// One instruction ready to send. `role` is the signer the program checks (owner, holder,
/// arbiter or admin); `shop` and `warranty` are what it is aimed at.
struct Action {
    name: &'static str,
    ix: Instruction,
    signers: Vec<Keypair>,
    role: Option<Pubkey>,
    shop: usize,
    warranty: Option<usize>,
    effect: Effect,
}

impl Action {
    fn new(
        name: &'static str,
        ix: Instruction,
        signers: &[&Keypair],
        role: Option<Pubkey>,
    ) -> Self {
        let signers = signers.iter().map(|k| k.insecure_clone()).collect();
        let (shop, warranty, effect) = (0, None, Effect::None);
        Action {
            name,
            ix,
            signers,
            role,
            shop,
            warranty,
            effect,
        }
    }
    fn at(mut self, shop: usize, warranty: Option<usize>) -> Self {
        (self.shop, self.warranty) = (shop, warranty);
        self
    }
    fn with(mut self, effect: Effect) -> Self {
        self.effect = effect;
        self
    }
}

/// An adversarial variant of an action: instruction, signers, kind (`ATTACK_KINDS`) and a label.
type Mutated = (Instruction, Vec<Keypair>, usize, String);

struct Walk {
    env: Env,
    rng: Rng,
    now: i64,
    relayer: Keypair,
    stranger: Keypair,
    m: Model,
    /// Every account after the previous step.
    world: World,
    tally: Tally,
}

fn refs(keys: &[Keypair]) -> Vec<&Keypair> {
    keys.iter().collect()
}

impl Walk {
    /// Three shops whose windows are drawn within the config limits, so that deadlines and
    /// dormancy fall at different moments in each walk.
    fn new(seed: u64) -> Self {
        let mut rng = Rng(seed);
        let mut env = Env::new();
        let mint = env.mint;
        let mut shops = Vec::new();
        for _ in 0..SHOPS {
            let windows = ShopWindows {
                response_secs: 60 + rng.below(120) as i64,
                repair_secs: 60 + rng.below(240) as i64,
                dispute_secs: 60 + rng.below(180) as i64,
                heartbeat_secs: 60 + rng.below(840) as i64,
                grace_secs: rng.below(120) as i64,
            };
            let (owner, owner_token) = env.shop_with_windows(FIRST_DEPOSIT, windows);
            let key = shop_pda(&owner.pubkey());
            shops.push(ShopActor {
                first: env.load(&key),
                vault: vault_pda(&key),
                owner,
                owner_token,
                key,
                issued_reserve: 0,
                free: FIRST_DEPOSIT,
                moved_in: FIRST_DEPOSIT,
                donated: 0,
            });
        }
        let relayer = env.funded();
        let stranger = env.funded();
        let stranger_token = env.put_token(&mint, &stranger.pubkey(), STRANGER_TOKENS);
        let fake_mint = Pubkey::new_unique();
        env.put_mint(&fake_mint);
        let world = env.world();
        let m = Model {
            tokens: world.token_total(&mint),
            shops,
            warranties: Vec::new(),
            mint,
            fake_mint,
            stranger_token,
        };
        Walk {
            world,
            env,
            rng,
            now: T0,
            relayer,
            stranger,
            m,
            tally: Tally::default(),
        }
    }

    /// Three times in four one of `fit`, else any of `all`: the walk mostly sends actions that
    /// can apply, and keeps trying them in the wrong state too.
    fn pick_fit(&mut self, fit: &[usize], all: &[usize]) -> Option<usize> {
        match fit.is_empty() || self.rng.below(4) == 0 {
            true => self.rng.pick(all),
            false => self.rng.pick(fit),
        }
    }

    /// A Claimed warranty, preferably one whose open claim `prefer` accepts given the shop.
    fn claimed_where(&mut self, prefer: impl Fn(&Claim, &Shop) -> bool) -> Option<usize> {
        let all = self.m.with_status(&[ws::CLAIMED]);
        let ok = |&i: &usize| {
            let c: Claim = self.world.load(&self.m.open_claim(i));
            prefer(
                &c,
                &self
                    .world
                    .load(&self.m.shops[self.m.warranties[i].shop].key),
            )
        };
        let fit: Vec<usize> = all.iter().copied().filter(ok).collect();
        self.pick_fit(&fit, &all)
    }

    /// A live warranty, preferably one `prefer` accepts given its record and its shop's.
    fn live_where(&mut self, prefer: impl Fn(&Warranty, &Shop) -> bool) -> Option<usize> {
        let all = self.m.with_status(&[ws::ACTIVE, ws::CLAIMED]);
        let ok = |&i: &usize| {
            let w: Warranty = self.world.load(&self.m.warranties[i].key);
            prefer(
                &w,
                &self
                    .world
                    .load(&self.m.shops[self.m.warranties[i].shop].key),
            )
        };
        let fit: Vec<usize> = all.iter().copied().filter(ok).collect();
        self.pick_fit(&fit, &all)
    }

    fn step(&mut self) {
        self.now += 1 + self.rng.below(10) as i64;
        self.env.set_time(self.now);
        let s = self.rng.below(SHOPS as u64) as usize;
        let n = HONEST.len() as u64;
        let tx = match self.rng.below(n + 8) {
            k if k < n => self.action(HONEST[k as usize], s).map(|a| self.honest(a)),
            k if k == n => {
                let a = self.donation(s);
                Some(self.honest(a))
            }
            k if k <= n + 4 => self.adversary(),
            k if k == n + 5 => self.above_free(s),
            _ => {
                self.now += 1 + self.rng.below(300) as i64;
                self.env.set_time(self.now);
                None
            }
        };
        self.tally.steps += 1;
        self.check(tx);
    }

    /// A warranty for `kind`: three times in four one where the action is due (a claim in the
    /// right state and window, an expired or orphaned warranty), else any live one.
    fn target(&mut self, kind: Kind) -> Option<usize> {
        let now = self.now;
        let timeout = limits().dispute_timeout_secs;
        let after_repair = |c: &Claim, s: &Shop| c.repair_deadline + s.dispute_secs;
        match kind {
            File => self.live_where(|w, _| w.status == ws::ACTIVE && now <= w.expires_at),
            Respond => self.claimed_where(|c, s| {
                c.status == cs::PENDING && now <= c.filed_at + s.response_secs
            }),
            Confirm => self.claimed_where(|c, _| c.status == cs::ACCEPTED),
            Escalate => self.claimed_where(|c, s| match c.status {
                cs::REJECTED => now <= c.dispute_deadline,
                cs::ACCEPTED => now > c.repair_deadline && now <= after_repair(c, s),
                _ => false,
            }),
            Resolve => self.claimed_where(|c, _| c.status == cs::DISPUTED),
            Unanswered => self.claimed_where(|c, s| {
                c.status == cs::PENDING && now > c.filed_at + s.response_secs
            }),
            StaleDispute => self
                .claimed_where(|c, _| c.status == cs::DISPUTED && now > c.escalated_at + timeout),
            CloseStale => self.claimed_where(|c, s| match c.status {
                cs::REJECTED => now > c.dispute_deadline,
                cs::ACCEPTED => now > after_repair(c, s),
                _ => false,
            }),
            Orphan => self.live_where(|_, shop| shop.status == shop_status::DORMANT),
            Release => self.live_where(|w, _| w.status == ws::ACTIVE && now > w.expires_at),
            _ => self.live_where(|_, _| true),
        }
    }

    /// Honest instruction of `kind` for shop `s` or a warranty; None if no warranty fits.
    fn action(&mut self, kind: Kind, s: usize) -> Option<Action> {
        if matches!(kind, Issue | Deposit | Withdraw | Heartbeat | Dormant) {
            return Some(self.shop_action(kind, s));
        }
        let i = self.target(kind)?;
        let relayer = self.relayer.insecure_clone();
        let stranger = self.stranger.insecure_clone();
        let (r, x) = (relayer.pubkey(), stranger.pubkey());
        let w = &self.m.warranties[i];
        let (key, wshop) = (w.key, self.m.shops[w.shop].key);
        let holder = w.holder.insecure_clone();
        let h = holder.pubkey();
        let held = |name, ix| Action::new(name, ix, &[&relayer, &holder], Some(h));
        let anyone = |name, ix| Action::new(name, ix, &[&stranger], None);
        let claim = (w.status == ws::CLAIMED).then(|| self.m.open_claim(i));
        let open = claim.unwrap_or_default();
        let a = match kind {
            File => held("file_claim", self.env.ix_file_claim(&r, &h, &key)),
            Respond => {
                let owner = self.m.shops[w.shop].owner.insecure_clone();
                let ix = self
                    .env
                    .ix_respond(&owner.pubkey(), &key, &open, self.rng.coin());
                Action::new("respond_claim", ix, &[&owner], Some(owner.pubkey()))
            }
            Confirm => held(
                "confirm_resolved",
                self.env
                    .ix_holder_claim(HolderAction::Confirm, &h, &wshop, &key, &open),
            ),
            Escalate => held(
                "escalate",
                self.env
                    .ix_holder_claim(HolderAction::Escalate, &h, &wshop, &key, &open),
            ),
            Resolve => {
                let arbiter = self.env.arbiter.insecure_clone();
                let ix = self
                    .env
                    .ix_resolve(&r, &arbiter.pubkey(), &key, &open, self.rng.coin());
                Action::new(
                    "resolve_dispute",
                    ix,
                    &[&relayer, &arbiter],
                    Some(arbiter.pubkey()),
                )
            }
            Unanswered => anyone(
                "settle_unanswered",
                self.env.ix_settle(Settle::Unanswered, &x, &key, &open),
            ),
            StaleDispute => anyone(
                "settle_stale_dispute",
                self.env.ix_settle(Settle::StaleDispute, &x, &key, &open),
            ),
            CloseStale => anyone("close_stale", self.env.ix_close_stale(&key, &open)),
            Orphan => anyone("claim_orphan", self.env.ix_claim_orphan(&x, &key, claim)),
            Release => anyone("release_expired", self.env.ix_release(&key)).with(Effect::Release),
            _ => {
                let next = Keypair::new();
                let ix = self.env.ix_transfer_holder(&h, &key, next.pubkey());
                held("transfer_holder", ix).with(Effect::Transfer(next))
            }
        };
        Some(a.at(self.m.warranties[i].shop, Some(i)))
    }

    /// Owner actions on shop `s`, or `declare_dormant` by the stranger (like the keeper, three
    /// times in four on a shop past its silence deadline).
    fn shop_action(&mut self, kind: Kind, s: usize) -> Action {
        let owner = self.m.shops[s].owner.insecure_clone();
        let (o, token) = (owner.pubkey(), self.m.shops[s].owner_token);
        let owned = |name, ix| Action::new(name, ix, &[&owner], Some(o)).at(s, None);
        match kind {
            Issue => self.issue(s),
            Deposit => {
                let amount = 1 + self.rng.below(500);
                let ix = self.env.ix_deposit(&o, &token, amount);
                owned("deposit", ix).with(Effect::Deposit(amount))
            }
            Withdraw => {
                let amount = 1 + self.rng.below(800);
                let ix = self.env.ix_withdraw(&o, &token, amount);
                owned("withdraw", ix).with(Effect::Withdraw(amount))
            }
            Heartbeat if self.rng.coin() => owned("heartbeat", self.env.ix_heartbeat(&o)),
            Heartbeat => {
                let hash = [self.rng.below(256) as u8; 32];
                owned("update_shop_profile", self.env.ix_update_profile(&o, hash))
            }
            _ => {
                let silent = |a: &ShopActor| {
                    let shop: Shop = self.world.load(&a.key);
                    shop.status == shop_status::ACTIVE
                        && self.now > shop.silence_deadline().unwrap()
                };
                let fit: Vec<usize> = (0..SHOPS).filter(|&k| silent(&self.m.shops[k])).collect();
                let s = self.pick_fit(&fit, &[s]).unwrap();
                let ix = self.env.ix_declare_dormant(&self.m.shops[s].key);
                Action::new("declare_dormant", ix, &[&self.stranger], None).at(s, None)
            }
        }
    }

    fn issue(&mut self, s: usize) -> Action {
        let owner = self.m.shops[s].owner.insecure_clone();
        let holder = Keypair::new();
        let reserve = 1 + self.rng.below(300);
        let term = 300 + self.rng.below(1_500) as i64;
        let params = IssueParams {
            holder: holder.pubkey(),
            reserve,
            term_secs: term,
            terms_hash: [7; 32],
            product_hash: [9; 32],
        };
        let id = self
            .world
            .load::<Shop>(&self.m.shops[s].key)
            .next_warranty_id;
        let key = warranty_pda(&self.m.shops[s].key, id);
        let ix = self.env.ix_issue(&owner.pubkey(), params);
        let a = Action::new("issue_warranty", ix, &[&owner], Some(owner.pubkey()));
        a.at(s, None)
            .with(Effect::Issue(key, holder, reserve, term))
    }

    /// Tokens sent straight to a vault by the stranger: the token program allows it, and the
    /// books must ignore it (I5).
    fn donation(&mut self, s: usize) -> Action {
        let amount = 1 + self.rng.below(50);
        let (from, to, by) = (
            self.m.stranger_token,
            self.m.shops[s].vault,
            self.stranger.pubkey(),
        );
        let ix = spl_token::instruction::transfer(&spl_token::ID, &from, &to, &by, &[], amount);
        let a = Action::new("token_transfer", ix.unwrap(), &[&self.stranger], None);
        a.at(s, None).with(Effect::Donate(amount))
    }

    /// `set_config` with new parameters; only the adversary uses it.
    fn set_config(&mut self) -> Action {
        let admin = self.env.admin.insecure_clone();
        let mut params = self.env.params();
        params.paused = self.rng.coin();
        params.default_arbiter = self.stranger.pubkey();
        let ix = self.env.ix_set_config(&admin.pubkey(), params);
        Action::new("set_config", ix, &[&admin], Some(admin.pubkey()))
    }

    fn honest(&mut self, a: Action) -> StepTx {
        let sent = self
            .env
            .send_metered(a.name, std::slice::from_ref(&a.ix), &refs(&a.signers));
        if sent.ok {
            self.tally.ok += 1;
            let (env, tally) = (&self.env, &mut self.tally);
            self.m
                .apply(env, self.now, a.shop, a.warranty, a.effect, tally);
        } else {
            self.tally.refused += 1;
        }
        StepTx {
            sent,
            shop: a.shop,
            warranty: a.warranty,
        }
    }

    /// I4: a privileged instruction with a wrong signer or one wrong account fails and changes
    /// nothing. Up to four draws for one whose honest twin would pass now, so that the refusal
    /// comes from the signer or account check, not from a deadline or a status.
    fn adversary(&mut self) -> Option<StepTx> {
        let mut chosen = None;
        for _ in 0..4 {
            let s = self.rng.below(SHOPS as u64) as usize;
            let a = match HONEST.get(self.rng.below(HONEST.len() as u64 + 1) as usize) {
                Some(&kind) => self.action(kind, s),
                None => Some(self.set_config()),
            };
            let Some(a) = a else { continue };
            let Some(m) = self.mutate(&a) else { continue };
            let live = self
                .env
                .would_pass(std::slice::from_ref(&a.ix), &refs(&a.signers));
            chosen = Some((a, m, live));
            if live {
                break;
            }
        }
        let (a, m, live) = chosen?;
        Some(self.refused(a.name, m, live, a.shop))
    }

    /// Sends an adversarial transaction; `check` then asserts it changed nothing (I4, I5).
    fn refused(&mut self, name: &'static str, m: Mutated, live: bool, shop: usize) -> StepTx {
        let (ix, signers, kind, what) = m;
        let sent = self.env.send_metered(name, &[ix], &refs(&signers));
        assert!(
            !sent.ok,
            "I4: {name} with {what} ({}) went through",
            ATTACK_KINDS[kind]
        );
        self.tally.attacks[kind] += 1;
        if live {
            self.tally.live[kind] += 1;
            self.tally.attacked.insert(name);
        }
        StepTx {
            sent,
            shop,
            warranty: None,
        }
    }

    /// A wrong signer (another actor signs in place of `role`) or one account replaced by
    /// another of the same kind.
    fn mutate(&mut self, a: &Action) -> Option<Mutated> {
        let swaps = self.account_swaps(a);
        let signer = a.role.filter(|_| swaps.is_empty() || self.rng.coin());
        let Some(role) = signer else {
            let i = self.rng.below(swaps.len().max(1) as u64) as usize;
            let (pairs, what) = swaps.get(i)?;
            let signers = a.signers.iter().map(|k| k.insecure_clone()).collect();
            return Some((swapped(&a.ix, pairs), signers, 1, what.to_string()));
        };
        let (attacker, funded, token, who) = self.attacker(&role);
        let mut pairs = vec![(role, attacker.pubkey())];
        if let Some(sh) = self.m.shops.iter().find(|x| x.owner.pubkey() == role) {
            pairs.push((sh.owner_token, token));
        }
        let pays = a.signers[0].pubkey() == role;
        let rest = a.signers.iter().filter(|k| k.pubkey() != role);
        let mut signers: Vec<Keypair> = rest.map(|k| k.insecure_clone()).collect();
        match (pays, funded) {
            (true, true) => signers.insert(0, attacker),
            (true, false) => {
                signers.insert(0, self.relayer.insecure_clone());
                signers.push(attacker);
            }
            _ => signers.push(attacker),
        }
        Some((swapped(&a.ix, &pairs), signers, 0, format!("{who} signing")))
    }

    /// A key other than `role`, with whether it holds SOL, a token account it controls and a label.
    fn attacker(&mut self, role: &Pubkey) -> (Keypair, bool, Pubkey, &'static str) {
        let st = self.m.stranger_token;
        let mut pool = vec![
            (self.stranger.insecure_clone(), true, st, "the stranger"),
            (self.relayer.insecure_clone(), true, st, "the relayer"),
            (self.env.admin.insecure_clone(), true, st, "the admin"),
            (self.env.arbiter.insecure_clone(), false, st, "the arbiter"),
        ];
        for sh in &self.m.shops {
            pool.push((
                sh.owner.insecure_clone(),
                true,
                sh.owner_token,
                "a shop owner",
            ));
        }
        let all: Vec<usize> = (0..self.m.warranties.len()).collect();
        if let Some(i) = self.rng.pick(&all) {
            pool.push((
                self.m.warranties[i].holder.insecure_clone(),
                false,
                st,
                "a holder",
            ));
        }
        pool.retain(|p| p.0.pubkey() != *role);
        let i = self.rng.below(pool.len() as u64) as usize;
        pool.swap_remove(i)
    }

    /// Wrong-account variants of `a`: each account the program ties to the others, replaced by
    /// another of the same kind (a payout holder by the stranger, with its token account).
    fn account_swaps(&mut self, a: &Action) -> Vec<(Vec<(Pubkey, Pubkey)>, &'static str)> {
        let mint = self.env.mint;
        let shops: Vec<Pubkey> = self.m.shops.iter().map(|x| x.key).collect();
        let vaults: Vec<Pubkey> = self.m.shops.iter().map(|x| x.vault).collect();
        let tokens: Vec<Pubkey> = self.m.shops.iter().map(|x| x.owner_token).collect();
        let ws_all = self.m.warranties.iter();
        let claims: Vec<Pubkey> = ws_all.flat_map(|w| w.claims.iter().map(|c| c.0)).collect();
        let own = a.warranty.map(|i| self.m.warranties[i].shop);
        // A warranty of the same shop would make another honest `release_expired`.
        let others: Vec<Pubkey> = (self.m.warranties.iter())
            .filter(|w| a.name != "release_expired" || Some(w.shop) != own)
            .map(|w| w.key)
            .collect();
        let x = self.stranger.pubkey();
        // Dismissing a dispute pays nothing: the program never reads the payout vault and holder
        // there (it only creates the named token account, paid by the fee payer).
        let pays = !(a.name == "resolve_dispute" && a.ix.data.get(8) == Some(&0));
        let mut out = Vec::new();
        for meta in a.ix.accounts.iter().filter(|m| !m.is_signer) {
            let k = meta.pubkey;
            let other = |list: &[Pubkey], rng: &mut Rng| {
                let rest: Vec<Pubkey> = list.iter().copied().filter(|p| *p != k).collect();
                rng.pick(&rest)
            };
            let holder = pays && self.m.warranties.iter().any(|w| w.holder.pubkey() == k);
            let (to, what) = if shops.contains(&k) && a.name != "declare_dormant" {
                (other(&shops, &mut self.rng), "another shop")
            } else if vaults.contains(&k) && pays {
                (other(&vaults, &mut self.rng), "another shop's vault")
            } else if self.m.warranties.iter().any(|w| w.key == k) {
                (other(&others, &mut self.rng), "another warranty")
            } else if claims.contains(&k) {
                (other(&claims, &mut self.rng), "another claim")
            } else if k == mint {
                (Some(self.m.fake_mint), "another mint")
            } else if k == spl_token::ID {
                (Some(associated_token::ID), "another token program")
            } else if tokens.contains(&k) {
                (Some(self.m.stranger_token), "the stranger's token account")
            } else if holder {
                out.push((
                    vec![(k, x), (ata(&k, &mint), ata(&x, &mint))],
                    "payout to the stranger",
                ));
                (None, "")
            } else {
                (None, "")
            };
            if let Some(to) = to {
                out.push((vec![(k, to)], what));
            }
        }
        out
    }

    /// I9: the owner asks for more than the free balance, which reaches into reserves locked for
    /// live warranties. It must fail and change nothing; withdrawing the free balance would pass.
    fn above_free(&mut self, s: usize) -> Option<StepTx> {
        let shop: Shop = self.world.load(&self.m.shops[s].key);
        if shop.locked_balance == 0 {
            return None;
        }
        let (owner, token) = (
            self.m.shops[s].owner.insecure_clone(),
            self.m.shops[s].owner_token,
        );
        let free = shop.free_balance;
        let twin = self.env.ix_withdraw(&owner.pubkey(), &token, free);
        let live = free > 0 && self.env.would_pass(&[twin], &[&owner]);
        let amount = free + 1 + self.rng.below(shop.locked_balance);
        let ix = self.env.ix_withdraw(&owner.pubkey(), &token, amount);
        let what = format!("{amount} asked, {free} free");
        Some(self.refused("withdraw", (ix, vec![owner], 2, what), live, s))
    }

    fn check(&mut self, tx: Option<StepTx>) {
        let before = std::mem::take(&mut self.world);
        let after = self.env.world();
        self.m
            .check(self.now, &before, &after, tx.as_ref(), &mut self.tally);
        self.world = after;
    }
}

#[test]
fn invariants_hold_over_seeded_random_walks() {
    let cfg = FuzzConfig::from_env();
    let started = Instant::now();
    let t = run_seeds(&cfg, |seed, at| {
        let mut walk = Walk::new(seed);
        for k in 0..cfg.steps {
            *at = k;
            walk.step();
        }
        walk.tally
    });
    println!("{}", t.report(&cfg, started.elapsed().as_secs_f64()));
    if !cfg.full() || t.walks < DEFAULT_SEEDS.len() {
        return;
    }
    // The walks must reach the interesting states and real attacks, or the invariants prove little.
    assert!(t.ok >= 200, "successful steps: {}", t.ok);
    assert!(
        t.paid > 0 && t.released > 0 && t.dormant > 0,
        "no payout, release or dormant shop"
    );
    assert!(t.donations > 0, "no tokens sent straight to a vault");
    assert!(
        t.live.iter().all(|&n| n > 0),
        "an attack kind never met a passing twin: {:?}",
        t.live
    );
    assert!(
        t.attacked.len() >= 10,
        "instructions attacked: {:?}",
        t.attacked
    );
    let taken = [0, 1, 2].map(|k| t.edges_taken(k).0);
    assert!(
        taken[0] == WARRANTY_EDGES.len() && taken[2] == SHOP_EDGES.len(),
        "edges: {taken:?}"
    );
    assert!(taken[1] >= 10, "claim edges taken: {}", taken[1]);
}

/// Plants a fault as if the step's transaction (accepted or refused) had made it, and asserts that
/// the checks stop with a message containing `tag`. The planted accounts are put back afterwards.
fn caught(walk: &mut Walk, ok: bool, tag: &str, plant: impl FnOnce(&mut Env)) {
    let saved = walk.env.svm.accounts_db().inner.clone();
    let before = walk.env.world();
    plant(&mut walk.env);
    let after = walk.env.world();
    let signers = vec![walk.stranger.pubkey()];
    let logs = String::new();
    let sent = Sent {
        name: "token_transfer",
        ok,
        fee: 0,
        signers,
        logs,
    };
    let tx = StepTx {
        sent,
        shop: 0,
        warranty: None,
    };
    let (m, now) = (&mut walk.m, walk.now);
    let check = || m.check(now, &before, &after, Some(&tx), &mut Tally::default());
    let err = catch_unwind(AssertUnwindSafe(check)).expect_err(tag);
    let msg = err.downcast_ref::<String>().cloned().unwrap_or_default();
    assert!(msg.contains(tag), "expected {tag}, got: {msg}");
    for k in before.changed(&after) {
        walk.env
            .svm
            .set_account(k, saved[&k].clone().into())
            .unwrap();
    }
}

/// The checks are not vacuous: each fault below, planted after 80 steps of a walk, is caught by
/// the invariant named.
#[test]
fn planted_faults_are_caught() {
    let mut walk = Walk::new(7);
    for _ in 0..80 {
        walk.step();
    }
    assert!(!walk.m.warranties.is_empty(), "the walk issued no warranty");
    let (w0, shop0, vault0) = (
        walk.m.warranties[0].key,
        walk.m.shops[0].key,
        walk.m.shops[0].vault,
    );
    let (st, x) = (walk.m.stranger_token, walk.stranger.pubkey());
    caught(&mut walk, true, "I5: tokens created or lost", |e| {
        e.edit(&st, |a| add_tokens(a, 1))
    });
    caught(&mut walk, true, "I5: vault of shop 0", |e| {
        e.edit(&st, |a| add_tokens(a, -1));
        e.edit(&vault0, |a| add_tokens(a, 1));
    });
    caught(
        &mut walk,
        true,
        "I5: token_transfer created or lost lamports",
        |e| e.edit(&x, |a| a.lamports += 1),
    );
    caught(
        &mut walk,
        true,
        "I5: token_transfer took lamports from",
        |e| {
            e.edit(&shop0, |a| a.lamports -= 1);
            e.edit(&x, |a| a.lamports += 1);
        },
    );
    caught(
        &mut walk,
        false,
        "I4: refused token_transfer changed",
        |e| e.poke::<Shop>(&shop0, |s| s.profile_hash = [0xEE; 32]),
    );
    caught(&mut walk, true, "I8: books of shop 0", |e| {
        e.poke::<Shop>(&shop0, |s| s.paid_count += 1)
    });
    caught(
        &mut walk,
        true,
        "I7: warranty 0 changed a field fixed at issue",
        |e| e.poke::<Warranty>(&w0, |w| w.expires_at += 1),
    );
    caught(&mut walk, true, "I6: holder of warranty 0 moved", |e| {
        e.poke::<Warranty>(&w0, |w| w.holder = Pubkey::new_unique())
    });
}
