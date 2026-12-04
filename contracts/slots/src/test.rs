use super::*;
use soroban_sdk::testutils::{
    storage::{Instance as _, Persistent as _, Temporary as _},
    Address as _, Ledger as _,
};

fn setup() -> (Env, Address, Address) {
    let env = Env::default();
    env.ledger().set_sequence_number(100);
    env.ledger().set_min_temp_entry_ttl(10);
    env.ledger().set_min_persistent_entry_ttl(100);
    env.ledger().set_max_entry_ttl(1_000_000);
    let contract = env.register(Slots, ());
    let player = Address::generate(&env);
    (env, contract, player)
}

#[test]
fn all_64_combinations_follow_the_scoring_table() {
    let mut losses = 0;
    let mut pairs = 0;
    let mut triples = 0;
    for a in 0..4 {
        for b in 0..4 {
            for c in 0..4 {
                let result = score([a, b, c]);
                if a == b && b == c {
                    assert_eq!(result, 10);
                    triples += 1;
                } else if a != b && b != c && a != c {
                    assert_eq!(result, 0);
                    losses += 1;
                } else {
                    assert_eq!(result, 2);
                    pairs += 1;
                }
            }
        }
    }
    assert_eq!((triples, pairs, losses), (4, 36, 24));
}

#[test]
fn spin_requires_the_players_authorization() {
    let (env, contract, player) = setup();
    let client = SlotsClient::new(&env, &contract);
    assert!(client.try_spin(&player).is_err());
    assert_eq!(client.stats(&player), Stats::default());
    assert_eq!(client.last_spin(&player), None);
}

#[test]
fn authorized_spins_return_and_store_the_same_result() {
    let (env, contract, player) = setup();
    env.mock_all_auths();
    let client = SlotsClient::new(&env, &contract);
    let mut total_points = 0;
    let mut winning_spins = 0;
    for spin_id in 1..=20 {
        let result = client.spin(&player);
        assert_eq!(result.spin_id, spin_id);
        assert_eq!(result.symbols.len(), 3);
        let symbols = [
            result.symbols.get(0).unwrap(),
            result.symbols.get(1).unwrap(),
            result.symbols.get(2).unwrap(),
        ];
        assert!(symbols.iter().all(|symbol| *symbol < 4));
        assert_eq!(result.points, score(symbols));
        total_points += u64::from(result.points);
        winning_spins += u64::from(result.points > 0);
        assert_eq!(result.total_points, total_points);
        assert_eq!(result.total_spins, spin_id);
        assert_eq!(result.winning_spins, winning_spins);
        assert_eq!(result.ledger, env.ledger().sequence());
        assert_eq!(client.last_spin(&player), Some(result));
        assert_eq!(
            client.stats(&player),
            Stats {
                total_points,
                total_spins: spin_id,
                winning_spins,
            }
        );
    }
}

#[test]
fn each_wallet_has_independent_statistics() {
    let (env, contract, first) = setup();
    let second = Address::generate(&env);
    env.mock_all_auths();
    let client = SlotsClient::new(&env, &contract);
    client.spin(&first);
    client.spin(&first);
    assert_eq!(client.stats(&second), Stats::default());
    assert_eq!(client.last_spin(&second), None);
    client.spin(&second);
    assert_eq!(client.stats(&first).total_spins, 2);
    assert_eq!(client.stats(&second).total_spins, 1);
}

#[test]
fn new_entries_receive_their_intended_ttls() {
    let (env, contract, player) = setup();
    env.mock_all_auths();
    SlotsClient::new(&env, &contract).spin(&player);
    env.as_contract(&contract, || {
        assert_eq!(
            env.storage()
                .persistent()
                .get_ttl(&DataKey::Stats(player.clone())),
            DURABLE_TTL_TARGET
        );
        assert_eq!(
            env.storage()
                .temporary()
                .get_ttl(&DataKey::LastSpin(player.clone())),
            RECENT_TTL_TARGET
        );
        assert_eq!(env.storage().instance().get_ttl(), DURABLE_TTL_TARGET);
    });
}

#[test]
fn durable_ttl_is_only_renewed_when_low_and_getters_do_not_extend_it() {
    let (env, contract, player) = setup();
    env.mock_all_auths();
    let client = SlotsClient::new(&env, &contract);
    client.spin(&player);
    env.ledger().set_sequence_number(200);
    client.spin(&player);
    client.stats(&player);
    client.last_spin(&player);
    env.as_contract(&contract, || {
        assert_eq!(
            env.storage()
                .persistent()
                .get_ttl(&DataKey::Stats(player.clone())),
            DURABLE_TTL_TARGET - 100
        );
        assert_eq!(env.storage().instance().get_ttl(), DURABLE_TTL_TARGET - 100);
        assert_eq!(
            env.storage()
                .temporary()
                .get_ttl(&DataKey::LastSpin(player.clone())),
            RECENT_TTL_TARGET
        );
    });

    env.ledger()
        .set_sequence_number(100 + DURABLE_TTL_TARGET - DURABLE_TTL_THRESHOLD + 1);
    client.spin(&player);
    env.as_contract(&contract, || {
        assert_eq!(
            env.storage()
                .persistent()
                .get_ttl(&DataKey::Stats(player.clone())),
            DURABLE_TTL_TARGET
        );
        assert_eq!(env.storage().instance().get_ttl(), DURABLE_TTL_TARGET);
    });
}

#[test]
fn ttl_targets_respect_a_lower_network_maximum() {
    let (env, contract, player) = setup();
    env.ledger().set_max_entry_ttl(1_000);
    env.mock_all_auths();
    SlotsClient::new(&env, &contract).spin(&player);
    env.as_contract(&contract, || {
        let maximum = env.storage().max_ttl();
        assert_eq!(
            env.storage()
                .persistent()
                .get_ttl(&DataKey::Stats(player.clone())),
            maximum
        );
        assert_eq!(
            env.storage()
                .temporary()
                .get_ttl(&DataKey::LastSpin(player.clone())),
            maximum
        );
        assert_eq!(env.storage().instance().get_ttl(), maximum);
    });
}

#[test]
fn overflowing_counters_fail_without_erasing_statistics() {
    let (env, contract, player) = setup();
    env.mock_all_auths();
    let stats = Stats {
        total_points: 50,
        total_spins: u64::MAX,
        winning_spins: 4,
    };
    env.as_contract(&contract, || {
        env.storage()
            .persistent()
            .set(&DataKey::Stats(player.clone()), &stats);
    });
    let client = SlotsClient::new(&env, &contract);
    assert!(client.try_spin(&player).is_err());
    assert_eq!(client.stats(&player), stats);
    assert_eq!(client.last_spin(&player), None);
}

#[test]
fn expired_recent_result_does_not_erase_cumulative_statistics() {
    let (env, contract, player) = setup();
    env.mock_all_auths();
    let client = SlotsClient::new(&env, &contract);
    client.spin(&player);
    let saved_stats = client.stats(&player);

    env.ledger()
        .set_sequence_number(100 + RECENT_TTL_TARGET + 1);
    assert_eq!(client.last_spin(&player), None);
    assert_eq!(client.stats(&player), saved_stats);

    let result = client.spin(&player);
    assert_eq!(result.spin_id, 2);
    assert_eq!(
        result.total_points,
        saved_stats.total_points + u64::from(result.points)
    );
    assert_eq!(client.last_spin(&player), Some(result));
}

#[test]
fn expired_persistent_statistics_are_restored_without_reinitializing() {
    let (env, contract, player) = setup();
    env.mock_all_auths();
    let client = SlotsClient::new(&env, &contract);
    client.spin(&player);
    let saved_stats = client.stats(&player);

    // Keep the contract itself live beyond the player's persistent entry to
    // isolate restoration of the player's statistics. The test host records
    // the required restoration, as transaction simulation does on the network.
    env.as_contract(&contract, || {
        let max_ttl = env.storage().max_ttl();
        env.storage().instance().extend_ttl(max_ttl, max_ttl);
    });
    env.ledger()
        .set_sequence_number(100 + DURABLE_TTL_TARGET + 1);

    assert_eq!(client.stats(&player), saved_stats);
    let result = client.spin(&player);
    assert_eq!(result.spin_id, 2);
    assert_eq!(
        result.total_points,
        saved_stats.total_points + u64::from(result.points)
    );
}
