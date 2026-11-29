//! A snapshot of every account in the LiteSVM world, and sends that report the fee and signers,
//! for the conservation and no-change checks of the random walks.

use std::collections::{BTreeMap, BTreeSet};

use anchor_lang::{
    prelude::Pubkey,
    solana_program::{instruction::Instruction, system_program},
    AccountDeserialize,
};
use anchor_spl::token::spl_token;
use solana_account::{Account, ReadableAccount};
use solana_keypair::Keypair;
use solana_message::{Message, VersionedMessage};
use solana_signer::Signer;
use solana_transaction::versioned::VersionedTransaction;

use super::Env;

/// Owner of the sysvar accounts (clock, recent blockhashes), left out of `World`.
const SYSVAR_OWNER: Pubkey = Pubkey::from_str_const("Sysvar1111111111111111111111111111111111111");

/// One account as the walk compares it. Data is kept for wallets, token accounts and program
/// accounts; for anything else (program code and loader data) only its length.
#[derive(Clone, PartialEq, Eq, Debug)]
pub struct Acc {
    pub lamports: u64,
    pub owner: Pubkey,
    pub len: usize,
    pub data: Vec<u8>,
}

/// Every account in the test world except sysvars (the clock and recent blockhashes move every
/// step).
#[derive(Default)]
pub struct World(pub BTreeMap<Pubkey, Acc>);

impl World {
    pub fn lamports(&self) -> u128 {
        self.0.values().map(|a| u128::from(a.lamports)).sum()
    }

    pub fn lamports_of(&self, key: &Pubkey) -> u64 {
        self.0.get(key).map_or(0, |a| a.lamports)
    }

    /// Token amount of `key`, or 0 if it does not exist.
    pub fn tokens(&self, key: &Pubkey) -> u64 {
        self.0
            .get(key)
            .map_or(0, |a| token_parts(a).map_or(0, |p| p.1))
    }

    /// Sum over every token account of `mint` in the world.
    pub fn token_total(&self, mint: &Pubkey) -> u128 {
        let parts = self.0.values().filter_map(token_parts);
        parts
            .filter(|p| p.0 == *mint)
            .map(|p| u128::from(p.1))
            .sum()
    }

    pub fn load<T: AccountDeserialize>(&self, key: &Pubkey) -> T {
        let acc = self.0.get(key).unwrap_or_else(|| panic!("{key} missing"));
        T::try_deserialize(&mut acc.data.as_slice()).unwrap()
    }

    /// Addresses whose lamports, owner or data differ, including accounts created or removed.
    pub fn changed(&self, after: &World) -> BTreeSet<Pubkey> {
        let keys = self.0.keys().chain(after.0.keys());
        keys.filter(|k| self.0.get(k) != after.0.get(k))
            .copied()
            .collect()
    }
}

/// (mint, amount) of an SPL token account, from the packed layout (mint 0..32, amount 64..72).
fn token_parts(a: &Acc) -> Option<(Pubkey, u64)> {
    (a.owner == spl_token::ID && a.data.len() == 165).then(|| {
        let amount = u64::from_le_bytes(a.data[64..72].try_into().unwrap());
        (Pubkey::try_from(&a.data[..32]).unwrap(), amount)
    })
}

/// One transaction as the invariants need it: the instruction name, the outcome, the fee and
/// every signer (the first one paid).
pub struct Sent {
    pub name: &'static str,
    pub ok: bool,
    pub fee: u64,
    pub signers: Vec<Pubkey>,
    pub logs: String,
}

impl Env {
    pub fn world(&self) -> World {
        let keep = [kekal::id(), spl_token::ID, system_program::ID];
        let accounts = self.svm.accounts_db().inner.iter();
        let accounts = accounts
            .filter(|(_, a)| *a.owner() != SYSVAR_OWNER)
            .map(|(k, a)| {
                let full = keep.contains(a.owner()) && !a.executable();
                let acc = Acc {
                    lamports: a.lamports(),
                    owner: *a.owner(),
                    len: a.data().len(),
                    data: if full { a.data().to_vec() } else { Vec::new() },
                };
                (*k, acc)
            });
        World(accounts.collect())
    }

    fn signed(
        &self,
        ixs: &[Instruction],
        signers: &[&Keypair],
    ) -> (VersionedTransaction, Vec<Pubkey>) {
        let mut keys: Vec<Pubkey> = Vec::new();
        let mut uniq: Vec<&Keypair> = Vec::new();
        for k in signers {
            if !keys.contains(&k.pubkey()) {
                keys.push(k.pubkey());
                uniq.push(k);
            }
        }
        let msg = Message::new_with_blockhash(ixs, Some(&keys[0]), &self.svm.latest_blockhash());
        let tx = VersionedTransaction::try_new(VersionedMessage::Legacy(msg), &uniq)
            .expect("walk built a transaction its signers cannot sign");
        (tx, keys)
    }

    /// Sends one transaction (the first signer pays; repeated signers are dropped).
    pub fn send_metered(
        &mut self,
        name: &'static str,
        ixs: &[Instruction],
        signers: &[&Keypair],
    ) -> Sent {
        let (tx, signers) = self.signed(ixs, signers);
        let res = self.svm.send_transaction(tx);
        self.svm.expire_blockhash();
        let (ok, fee, logs) = match res {
            Ok(meta) => (true, meta.fee, String::new()),
            Err(e) => (false, e.meta.fee, e.meta.logs.join("\n")),
        };
        Sent {
            name,
            ok,
            fee,
            signers,
            logs,
        }
    }

    /// Rewrites an account in place (used to plant faults the checks must catch).
    pub fn edit(&mut self, key: &Pubkey, f: impl FnOnce(&mut Account)) {
        let mut acc = self.svm.get_account(key).unwrap();
        f(&mut acc);
        self.svm.set_account(*key, acc).unwrap();
    }

    /// Whether the transaction would succeed now; nothing is written.
    pub fn would_pass(&self, ixs: &[Instruction], signers: &[&Keypair]) -> bool {
        let (tx, _) = self.signed(ixs, signers);
        self.svm.simulate_transaction(tx).is_ok()
    }
}

/// Adds `d` to the amount of a packed SPL token account.
pub fn add_tokens(acc: &mut Account, d: i64) {
    let amount = u64::from_le_bytes(acc.data[64..72].try_into().unwrap());
    acc.data[64..72].copy_from_slice(&amount.wrapping_add_signed(d).to_le_bytes());
}

/// Copy of `ix` with every account `from` replaced by `to`.
pub fn swapped(ix: &Instruction, pairs: &[(Pubkey, Pubkey)]) -> Instruction {
    let mut ix = ix.clone();
    for meta in &mut ix.accounts {
        if let Some((_, to)) = pairs.iter().find(|(from, _)| *from == meta.pubkey) {
            meta.pubkey = *to;
        }
    }
    ix
}
