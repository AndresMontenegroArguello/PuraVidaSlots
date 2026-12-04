#![no_std]

use soroban_sdk::{
    contract, contracterror, contractimpl, contracttype, panic_with_error, vec, Address, Env, Vec,
};

// TTLs are counts of ledger closings, not promises about wall-clock time.
// Durable data is renewed only when it nears expiry; the recent-result cache
// is refreshed after each spin. Network minimum TTLs can keep data longer.
pub const DURABLE_TTL_TARGET: u32 = 518_400;
pub const DURABLE_TTL_THRESHOLD: u32 = 120_960;
pub const RECENT_TTL_TARGET: u32 = 17_280;

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub enum DataKey {
    Stats(Address),
    LastSpin(Address),
}

#[contracttype]
#[derive(Clone, Debug, Default, Eq, PartialEq)]
pub struct Stats {
    pub total_points: u64,
    pub total_spins: u64,
    pub winning_spins: u64,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct SpinResult {
    /// Monotonically increasing spin number for this player, not a global ID.
    pub spin_id: u64,
    /// Exactly three symbols: 0 coconut, 1 sloth, 2 coffee, 3 volcano.
    pub symbols: Vec<u32>,
    pub points: u32,
    pub total_points: u64,
    pub total_spins: u64,
    pub winning_spins: u64,
    pub ledger: u32,
}

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq)]
#[repr(u32)]
pub enum Error {
    CounterOverflow = 1,
}

#[contract]
pub struct Slots;

#[contractimpl]
impl Slots {
    /// Play one demo spin. The caller supplies only the player address; the
    /// contract chooses symbols and awards points. No assets are transferred.
    ///
    /// This single-transaction PRNG game is a learning demo. It does not claim
    /// manipulation-resistant gambling or competition fairness.
    pub fn spin(env: Env, player: Address) -> SpinResult {
        player.require_auth();

        let symbols = [
            env.prng().gen_range::<u64>(0..4) as u32,
            env.prng().gen_range::<u64>(0..4) as u32,
            env.prng().gen_range::<u64>(0..4) as u32,
        ];
        let points = score(symbols);
        let mut stats = read_stats(&env, &player);
        stats.total_spins = checked_add(&env, stats.total_spins, 1);
        stats.total_points = checked_add(&env, stats.total_points, points.into());
        if points > 0 {
            stats.winning_spins = checked_add(&env, stats.winning_spins, 1);
        }

        let result = SpinResult {
            spin_id: stats.total_spins,
            symbols: vec![&env, symbols[0], symbols[1], symbols[2]],
            points,
            total_points: stats.total_points,
            total_spins: stats.total_spins,
            winning_spins: stats.winning_spins,
            ledger: env.ledger().sequence(),
        };

        let stats_key = DataKey::Stats(player.clone());
        env.storage().persistent().set(&stats_key, &stats);
        let (threshold, target) = durable_ttl(&env);
        env.storage()
            .persistent()
            .extend_ttl(&stats_key, threshold, target);

        let recent_key = DataKey::LastSpin(player);
        env.storage().temporary().set(&recent_key, &result);
        let recent_target = RECENT_TTL_TARGET.min(env.storage().max_ttl());
        env.storage()
            .temporary()
            .extend_ttl(&recent_key, recent_target, recent_target);

        // This SDK method extends BOTH this contract's instance and Wasm code.
        env.storage().instance().extend_ttl(threshold, target);
        result
    }

    /// Read cumulative statistics without mutating state or renewing TTL.
    pub fn stats(env: Env, player: Address) -> Stats {
        read_stats(&env, &player)
    }

    /// Return the recent-result cache, or None for a new player/expired cache.
    pub fn last_spin(env: Env, player: Address) -> Option<SpinResult> {
        env.storage().temporary().get(&DataKey::LastSpin(player))
    }
}

fn read_stats(env: &Env, player: &Address) -> Stats {
    // An archived persistent entry is not a missing entry. The Stellar host
    // requires it to be restored before execution can read it; that error must
    // propagate. None here means the player has never had a stats entry.
    env.storage()
        .persistent()
        .get(&DataKey::Stats(player.clone()))
        .unwrap_or_default()
}

fn durable_ttl(env: &Env) -> (u32, u32) {
    let target = DURABLE_TTL_TARGET.min(env.storage().max_ttl());
    (DURABLE_TTL_THRESHOLD.min(target), target)
}

fn checked_add(env: &Env, current: u64, increment: u64) -> u64 {
    current
        .checked_add(increment)
        .unwrap_or_else(|| panic_with_error!(env, Error::CounterOverflow))
}

fn score(symbols: [u32; 3]) -> u32 {
    let [a, b, c] = symbols;
    if a == b && b == c {
        10
    } else if a == b || a == c || b == c {
        2
    } else {
        0
    }
}

#[cfg(test)]
mod test;
