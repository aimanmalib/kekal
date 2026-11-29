//! Running the seeded random walks of `test_invariants.rs`: the generator, the walk size read
//! from the environment, the tally of what the walks reached, and a runner that names the seed
//! and step of a violation.

use std::collections::BTreeSet;
use std::panic::{catch_unwind, resume_unwind, AssertUnwindSafe};
use std::sync::atomic::{AtomicBool, AtomicUsize, Ordering::Relaxed};
use std::sync::Mutex;
use std::time::Instant;

use super::{edge_name, EDGE_TABLES};

/// SplitMix64: small, deterministic and dependency-free.
pub struct Rng(pub u64);

impl Rng {
    pub fn next_u64(&mut self) -> u64 {
        self.0 = self.0.wrapping_add(0x9E37_79B9_7F4A_7C15);
        let mut z = self.0;
        z = (z ^ (z >> 30)).wrapping_mul(0xBF58_476D_1CE4_E5B9);
        z = (z ^ (z >> 27)).wrapping_mul(0x94D0_49BB_1331_11EB);
        z ^ (z >> 31)
    }
    pub fn below(&mut self, n: u64) -> u64 {
        self.next_u64() % n
    }
    pub fn coin(&mut self) -> bool {
        self.below(2) == 0
    }
    pub fn pick<T: Copy>(&mut self, items: &[T]) -> Option<T> {
        (!items.is_empty()).then(|| items[self.below(items.len() as u64) as usize])
    }
}

pub const DEFAULT_SEEDS: [u64; 4] = [1, 7, 42, 2026];
pub const DEFAULT_STEPS: usize = 200;

/// Walk size. `KEKAL_FUZZ_SEEDS` = number of seeds (the four defaults first, then seeds drawn from
/// a fixed generator), `KEKAL_FUZZ_SEED` = one seed to replay, `KEKAL_FUZZ_STEPS` = steps per seed,
/// `KEKAL_FUZZ_THREADS` = walks run in parallel, `KEKAL_FUZZ_SECS` = no new walk starts after this
/// many seconds (for long campaigns). Unset: 4 seeds x 200 steps on one thread.
pub struct FuzzConfig {
    pub seeds: Vec<u64>,
    pub steps: usize,
    pub threads: usize,
    pub secs: Option<u64>,
}

fn env_num(name: &str) -> Option<u64> {
    let raw = std::env::var(name).ok()?;
    let n = raw.trim().parse();
    Some(n.unwrap_or_else(|_| panic!("{name} must be a whole number, got {raw:?}")))
}

impl FuzzConfig {
    pub fn from_env() -> Self {
        let steps = env_num("KEKAL_FUZZ_STEPS").map_or(DEFAULT_STEPS, |n| n as usize);
        let threads = env_num("KEKAL_FUZZ_THREADS").map_or(1, |n| n.max(1) as usize);
        let seeds = match env_num("KEKAL_FUZZ_SEED") {
            Some(seed) => vec![seed],
            None => {
                let count = env_num("KEKAL_FUZZ_SEEDS").map_or(DEFAULT_SEEDS.len(), |n| n as usize);
                let mut more = Rng(0x6B65_6B61_6C00);
                (0..count)
                    .map(|i| {
                        DEFAULT_SEEDS
                            .get(i)
                            .copied()
                            .unwrap_or_else(|| more.next_u64())
                    })
                    .collect()
            }
        };
        Self {
            seeds,
            steps,
            threads,
            secs: env_num("KEKAL_FUZZ_SECS"),
        }
    }

    /// The default walks or longer ones that contain them: the coverage floors of the test apply.
    pub fn full(&self) -> bool {
        self.seeds.starts_with(&DEFAULT_SEEDS) && self.steps >= DEFAULT_STEPS
    }
}

/// Adversarial transaction kinds, as counted in `Tally::attacks`.
pub const ATTACK_KINDS: [&str; 3] = [
    "wrong signer",
    "wrong account",
    "amount above the free balance",
];

/// What the walks did and reached.
#[derive(Default)]
pub struct Tally {
    pub walks: usize,
    pub steps: usize,
    pub ok: usize,
    pub refused: usize,
    pub paid: usize,
    pub released: usize,
    pub dormant: usize,
    pub donations: usize,
    /// Adversarial transactions by kind (`ATTACK_KINDS`), all refused with nothing changed.
    pub attacks: [usize; 3],
    /// Of those, the ones whose honest twin would have passed at that moment.
    pub live: [usize; 3],
    /// Instructions attacked while their honest twin would have passed.
    pub attacked: BTreeSet<&'static str>,
    /// Times each edge of `WARRANTY_EDGES`, `CLAIM_EDGES` and `SHOP_EDGES` was taken.
    pub edges: [Vec<usize>; 3],
}

impl Tally {
    pub fn add(&mut self, t: &Tally) {
        self.walks += t.walks;
        self.steps += t.steps;
        self.ok += t.ok;
        self.refused += t.refused;
        self.paid += t.paid;
        self.released += t.released;
        self.dormant += t.dormant;
        self.donations += t.donations;
        for k in 0..3 {
            self.attacks[k] += t.attacks[k];
            self.live[k] += t.live[k];
            for (e, n) in t.edges[k].iter().enumerate() {
                self.took(k, e, *n);
            }
        }
        self.attacked.extend(&t.attacked);
    }

    pub fn took(&mut self, table: usize, edge: usize, times: usize) {
        self.edges[table].resize(EDGE_TABLES[table].len(), 0);
        self.edges[table][edge] += times;
    }

    /// "From -> To n" for every edge of table `t`.
    pub fn edge_counts(&self, t: usize) -> String {
        let n = |e: usize| self.edges[t].get(e).copied().unwrap_or(0);
        let all = (0..EDGE_TABLES[t].len()).map(|e| format!("{} {}", edge_name(t, e), n(e)));
        all.collect::<Vec<_>>().join(", ")
    }

    /// Edges of table `t` taken at least once, and the names of those never taken.
    pub fn edges_taken(&self, t: usize) -> (usize, Vec<String>) {
        let n = |e: usize| self.edges[t].get(e).copied().unwrap_or(0);
        let missed = (0..EDGE_TABLES[t].len()).filter(|&e| n(e) == 0);
        let missed: Vec<String> = missed.map(|e| edge_name(t, e)).collect();
        (EDGE_TABLES[t].len() - missed.len(), missed)
    }

    pub fn report(&self, cfg: &FuzzConfig, secs: f64) -> String {
        let (attacks, live) = (
            self.attacks.iter().sum::<usize>(),
            self.live.iter().sum::<usize>(),
        );
        let kinds: Vec<String> = (0..3)
            .map(|k| format!("{} {}", self.attacks[k], ATTACK_KINDS[k]))
            .collect();
        let edges: Vec<String> = ["warranty", "claim", "shop"]
            .iter()
            .enumerate()
            .map(|(t, name)| {
                let (taken, missed) = self.edges_taken(t);
                format!("{name} {taken}/{} {missed:?}", EDGE_TABLES[t].len())
            })
            .collect();
        format!(
            "walks: {} seeds x {} steps = {} steps on {} thread(s) in {secs:.1} s\n\
             honest: {} ok, {} refused by the program; paid {}, released {}, dormant {}, tokens sent to vaults {}\n\
             adversarial: {attacks} refused with nothing changed ({}); honest twin would have passed for {live}; \
             instructions attacked that way: {}\n\
             status edges taken (never taken in brackets): {}\n\
             warranty edges: {}\nclaim edges: {}",
            self.walks,
            cfg.steps,
            self.steps,
            cfg.threads,
            self.ok,
            self.refused,
            self.paid,
            self.released,
            self.dormant,
            self.donations,
            kinds.join(", "),
            self.attacked.len(),
            edges.join(", "),
            self.edge_counts(0),
            self.edge_counts(1)
        )
    }
}

/// Runs `walk(seed, &mut step)` for every seed of `cfg` (in order, until `cfg.secs` have passed)
/// on `cfg.threads` threads and adds up the tallies. `walk` keeps `step` at the step it is on; a
/// violation prints the seed and step to replay, then fails the test.
pub fn run_seeds(cfg: &FuzzConfig, walk: impl Fn(u64, &mut usize) -> Tally + Sync) -> Tally {
    let total = Mutex::new(Tally::default());
    let (next, failed) = (AtomicUsize::new(0), AtomicBool::new(false));
    let started = Instant::now();
    let in_time = || cfg.secs.is_none_or(|b| started.elapsed().as_secs() < b);
    std::thread::scope(|scope| {
        for _ in 0..cfg.threads.min(cfg.seeds.len()) {
            scope.spawn(|| {
                while !failed.load(Relaxed) && in_time() {
                    let Some(&seed) = cfg.seeds.get(next.fetch_add(1, Relaxed)) else {
                        break;
                    };
                    let mut at = 0;
                    match catch_unwind(AssertUnwindSafe(|| walk(seed, &mut at))) {
                        Ok(mut t) => {
                            t.walks = 1;
                            total.lock().unwrap().add(&t);
                        }
                        Err(e) => {
                            failed.store(true, Relaxed);
                            eprintln!(
                                "invariant violated at seed {seed}, step {at} (counting from 0). Replay: \
                                 KEKAL_FUZZ_SEED={seed} KEKAL_FUZZ_STEPS={} \
                                 cargo test -p kekal --test test_invariants -- --nocapture",
                                at + 1
                            );
                            resume_unwind(e);
                        }
                    }
                }
            });
        }
    });
    total.into_inner().unwrap()
}
