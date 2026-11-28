//! The program's rules as the random walks check them: status edges and the instructions that
//! take them, fields that never change, and when a reserve may move. Read from `src/instructions`.

use anchor_lang::prelude::Pubkey;
use kekal::{claim_status as c, shop_status, warranty_status as w, Claim, Shop, Warranty};

use super::limits;

/// Marks a warranty or claim that does not exist yet.
pub const NEW: u8 = u8::MAX;

/// A status edge and the instructions that may take it.
pub type Edge = (u8, u8, &'static [&'static str]);

/// Warranty status edges (`pay` sets Paid out, `close_open_claim` sets Active again).
pub const WARRANTY_EDGES: &[Edge] = &[
    (NEW, w::ACTIVE, &["issue_warranty"]),
    (w::ACTIVE, w::CLAIMED, &["file_claim"]),
    (
        w::CLAIMED,
        w::ACTIVE,
        &["confirm_resolved", "resolve_dispute", "close_stale"],
    ),
    (
        w::CLAIMED,
        w::PAID_OUT,
        &[
            "resolve_dispute",
            "settle_unanswered",
            "settle_stale_dispute",
            "claim_orphan",
        ],
    ),
    (w::ACTIVE, w::PAID_OUT, &["claim_orphan"]),
    (w::ACTIVE, w::RELEASED, &["release_expired"]),
];

/// Claim status edges (`respond.rs`, `holder.rs`, `settle.rs`, `dormant.rs`).
pub const CLAIM_EDGES: &[Edge] = &[
    (NEW, c::PENDING, &["file_claim"]),
    (c::PENDING, c::ACCEPTED, &["respond_claim"]),
    (c::PENDING, c::REJECTED, &["respond_claim"]),
    (c::PENDING, c::PAID_TIMEOUT, &["settle_unanswered"]),
    (
        c::ACCEPTED,
        c::RESOLVED,
        &["confirm_resolved", "close_stale"],
    ),
    (c::ACCEPTED, c::DISPUTED, &["escalate"]),
    (c::REJECTED, c::DISPUTED, &["escalate"]),
    (c::REJECTED, c::CLOSED, &["close_stale"]),
    (c::DISPUTED, c::PAID_ARBITER, &["resolve_dispute"]),
    (c::DISPUTED, c::DISMISSED, &["resolve_dispute"]),
    (c::DISPUTED, c::PAID_STALE, &["settle_stale_dispute"]),
    (c::PENDING, c::PAID_ORPHAN, &["claim_orphan"]),
    (c::ACCEPTED, c::PAID_ORPHAN, &["claim_orphan"]),
    (c::REJECTED, c::PAID_ORPHAN, &["claim_orphan"]),
    (c::DISPUTED, c::PAID_ORPHAN, &["claim_orphan"]),
];

/// Shop status edges (`dormant.rs`); Dormant is final.
pub const SHOP_EDGES: &[Edge] = &[(
    shop_status::ACTIVE,
    shop_status::DORMANT,
    &["declare_dormant"],
)];

/// Status names for reports, indexed by status value, per edge table.
pub const STATUS_NAMES: [&[&str]; 3] = [
    &["Active", "Claimed", "Paid out", "Released"],
    &[
        "Pending",
        "Accepted",
        "Rejected",
        "Disputed",
        "Resolved",
        "Paid timeout",
        "Paid arbiter",
        "Dismissed",
        "Closed",
        "Paid orphan",
        "Paid stale",
    ],
    &["Active", "Dormant"],
];
pub const EDGE_TABLES: [&[Edge]; 3] = [WARRANTY_EDGES, CLAIM_EDGES, SHOP_EDGES];

/// "From -> To" for edge `e` of table `t`.
pub fn edge_name(t: usize, e: usize) -> String {
    let (from, to, _) = EDGE_TABLES[t][e];
    let name = |s: u8| {
        STATUS_NAMES[t]
            .get(usize::from(s))
            .copied()
            .unwrap_or("new")
    };
    format!("{} -> {}", name(from), name(to))
}

/// A claim that can still change: Pending, Accepted, Rejected or Disputed.
pub fn claim_open(status: u8) -> bool {
    matches!(status, c::PENDING | c::ACCEPTED | c::REJECTED | c::DISPUTED)
}

/// Index of the edge `from -> to` in `table` that instruction `ix` may take; panics otherwise.
pub fn edge(table: &[Edge], what: &str, from: u8, to: u8, ix: &str) -> usize {
    let hit = table
        .iter()
        .position(|(f, t, by)| *f == from && *t == to && by.contains(&ix));
    hit.unwrap_or_else(|| panic!("I7: {what} status {from} -> {to} is not an edge {ix} may take"))
}

/// Shop fields no instruction may change after `create_shop`.
pub fn shop_fixed(s: &Shop) -> (Pubkey, Pubkey, Pubkey, Pubkey, [i64; 6], [u8; 3]) {
    let times = [
        s.response_secs,
        s.repair_secs,
        s.dispute_secs,
        s.heartbeat_secs,
        s.grace_secs,
        s.created_at,
    ];
    let bytes = [s.bump, s.vault_bump, s.flags];
    (s.owner, s.mint, s.vault, s.arbiter, times, bytes)
}

/// Warranty fields no instruction may change after `issue_warranty`.
pub fn warranty_fixed(w: &Warranty) -> (Pubkey, u64, u64, [u8; 32], [u8; 32], i64, i64, u8) {
    let (shop, id, reserve) = (w.shop, w.id, w.reserve);
    (
        shop,
        id,
        reserve,
        w.terms_hash,
        w.product_hash,
        w.issued_at,
        w.expires_at,
        w.bump,
    )
}

/// I7 (timing): the edges that end a claim or move a reserve happen only once they are due,
/// re-derived from the state before the step. `claim` is the open claim before the step.
pub fn assert_due(ix: &str, now: i64, w: &Warranty, claim: Option<&Claim>, shop: &Shop) {
    let owed = shop.status == shop_status::DORMANT && w.expires_at >= shop.dormant_at;
    let open = || claim.expect("a claim edge without an open claim");
    let due = match ix {
        "settle_unanswered" => now > open().filed_at + shop.response_secs,
        "settle_stale_dispute" => now > open().escalated_at + limits().dispute_timeout_secs,
        "close_stale" if open().status == c::REJECTED => now > open().dispute_deadline,
        "close_stale" => now > open().repair_deadline + shop.dispute_secs,
        "claim_orphan" => owed,
        "release_expired" => now > w.expires_at && !owed,
        _ => true,
    };
    assert!(due, "I7: {ix} on warranty {} before it was due", w.id);
}
