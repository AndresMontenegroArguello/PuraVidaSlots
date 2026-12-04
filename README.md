# Pura Vida Slots

A small casino-inspired slot machine built with Django, JavaScript, and a Rust smart contract on Stellar Testnet.

> **Status: local Django foundation ready.** The game design and a static casino-style development page are in place. Wallet integration, playable spins, and the Rust contract are still in development. Nothing has been deployed yet.

## The game

Connect a Testnet wallet, spin three reels, and collect demo points when symbols match.

Each reel independently draws from four equally likely symbols: coconut, sloth, coffee, and volcano.

| Result | Points | Theoretical probability |
| --- | ---: | ---: |
| Three matching symbols | 10 | 6.25% |
| Exactly two matching symbols | 2 | 56.25% |
| Three different symbols | 0 | 37.5% |

These probabilities assume independent, uniform draws. A winning spin means any spin that awards points. Points have no monetary value; this project has no wagers, deposits, withdrawals, or prizes.

## Technology and responsibilities

- **Django:** serves the game page and application configuration.
- **HTML, CSS, and vanilla JavaScript:** render the casino interface, animate the reels, connect the wallet, and show transaction status.
- **Rust and Soroban:** authorize the player, generate the symbols, apply the scoring rules, and update player statistics on Stellar.
- **Stellar Testnet:** executes the deployed contract and records confirmed results.

The browser will request a spin, not supply its symbols or score. The contract will decide the outcome. The interface will display the result of the specific confirmed transaction.

## Planned player flow

1. Open the game and connect a supported wallet on Stellar Testnet.
2. Click **Spin** and approve the transaction in the wallet.
3. Watch the reels while the application waits for confirmation.
4. See the confirmed symbols, points awarded, and updated statistics.
5. Follow the transaction link to inspect the spin independently.

The interface will distinguish rejected approvals, pending transactions, confirmed results, and failures. An uncertain submission will be checked before a replacement transaction is created.

## Run the current local starter

Install [uv](https://docs.astral.sh/uv/getting-started/installation/), then run these commands from the repository root:

```sh
uv sync
DJANGO_DEBUG=True uv run python manage.py runserver
```

Open <http://127.0.0.1:8000/>. The current page is a static development preview: wallet connection and spinning are deliberately disabled. It does not generate or display fabricated game results.

The project selects Python 3.13 and Django 5.2 LTS. `uv.lock` records the resolved dependencies. No database or migrations are needed for this initial page.

To run Django's configuration checks:

```sh
DJANGO_DEBUG=True uv run python manage.py check
```

Settings are read from process environment variables. `.env.example` documents the available settings, but `.env` files are not loaded automatically. Debug mode is off by default, and a secret key is required outside local debug mode. Production hosting configuration will be added before deployment.

## Current project layout

```text
config/                  Django settings and application entry points
game/                    Game page, templates, and static styles
manage.py                Django command-line entry point
pyproject.toml           Python dependency and project configuration
uv.lock                  Resolved dependency versions
```

The Rust contract and wallet integration will be added in subsequent milestones.

## Storage and TTL design

TTL (time to live) determines how many ledger closings a contract storage entry remains active. The initial design separates disposable recent results from durable statistics:

| Data | Storage | Reason |
| --- | --- | --- |
| Latest confirmed spin per player | Temporary | Useful for restoring the recent result after a refresh, but safe to discard after expiry. |
| Total points, spins, and winning spins per player | Persistent | Statistics should remain recoverable when a player returns. |
| Contract configuration | Instance, if needed | Small shared configuration belongs with the contract instance. |

During implementation, statistics will have their TTL extended when their remaining lifetime falls below a chosen threshold. Contract instance and executable-code lifetimes also need maintenance. Exact thresholds will be documented after checking the target network limits.

Expired temporary entries cannot be restored. Expired persistent entries can be archived and restored; they must not be treated as new players with zero statistics. A missing recent-result entry will not erase cumulative statistics.

## Randomness and limitations

The first version will use Soroban's built-in pseudorandom generator. Its seed is derived from network information, becomes public, and can be influenced by validators. In addition, a simple single-transaction game can be vulnerable to callers selectively aborting unfavorable outcomes.

This is a learning game with contract-enforced scoring, not a claim of gambling-grade or competition-grade fairness. A future version involving valuable rewards would need a separate randomness and settlement design.

Testnet uses free test XLM and is periodically reset. Contract deployments, accounts, and statistics on Testnet must not be treated as permanent.

## Deployment

| Item | Current status |
| --- | --- |
| Network | Stellar Testnet |
| Contract address | Not deployed yet |
| Public frontend URL | Not published yet |
| Supported wallet | To be integrated |

The actual contract address, public URL, and wallet instructions will be added as those milestones are completed.

## Development milestones

- [x] Define the initial rules, stack, and storage design.
- [x] Create the project README.
- [x] Add the local Django foundation and static casino-style development page.
- [ ] Complete the interactive casino interface.
- [ ] Implement and test the Rust contract.
- [ ] Test authorization, scoring, statistics, TTL renewal, and expiry behavior.
- [ ] Connect the wallet and display confirmed contract results.
- [ ] Deploy the contract to Testnet and publish the Django application.
- [ ] Verify the complete player flow and finish the README.

This assignment uses a new repository. Work will be committed incrementally in meaningful steps, with at least 20 commits and all deliverable work on `main`.

## References

- [Stellar smart contracts](https://developers.stellar.org/docs/learn/fundamentals/contract-development/overview)
- [Soroban pseudorandom generator and its limitations](https://docs.rs/soroban-sdk/latest/soroban_sdk/prng/index.html)
- [Stellar storage types and TTL](https://developers.stellar.org/docs/build/guides/storage/choosing-the-right-storage)
- [Stellar networks and Testnet resets](https://developers.stellar.org/docs/networks)
- [Django documentation](https://docs.djangoproject.com/)
