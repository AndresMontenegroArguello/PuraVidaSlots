# Pura Vida Slots

A small casino-inspired slot machine built with Django, JavaScript, and a Rust smart contract on Stellar Testnet.

> **Status: contract deployed and Django frontend published on Stellar Testnet.** The game uses demo points only. The local Varial player flow has been tested; the public wallet flow is the final check.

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

The browser requests a spin without supplying symbols or score. The contract decides the outcome. The interface displays the result of the specific confirmed transaction.

## Player flow

1. Open the game and connect a supported wallet on Stellar Testnet.
2. Click **Spin** and approve the transaction in the wallet.
3. Watch the reels while the application waits for confirmation.
4. See the confirmed symbols, points awarded, and updated statistics.
5. Follow the transaction link to inspect the spin independently.

The interface distinguishes rejected approvals, pending transactions, confirmed results, and failures. An uncertain submission is checked before a replacement transaction is created.

## Run locally

Install [uv](https://docs.astral.sh/uv/getting-started/installation/) and Node.js. From the repository root, run:

```sh
uv sync
npm ci
npm run build
DJANGO_DEBUG=True STELLAR_CONTRACT_ID=CCR2BKZMZ7RIEI57DFVQF4BVFUMV32UNG66BP4MTKKR5Z72ZB657RCH3 uv run python manage.py runserver
```

Open <http://127.0.0.1:8000/> in a regular browser with the [Varial wallet](https://varialwallet.com/) extension installed and configured for Testnet. The Codex in-app browser does not load that external extension. Fund the Testnet account with free test XLM. The game page connects to the deployed contract; each spin needs a wallet approval and network confirmation. If `STELLAR_CONTRACT_ID` is absent, the page clearly disables wallet play.

For a step-by-step first spin, follow the [browser playtest guide](docs/PLAYTEST.md).

The project selects Python 3.13 and Django 5.2 LTS. `uv.lock` and `package-lock.json` record resolved dependencies. No database or migrations are needed: game state lives in the contract.

To run Django's configuration checks:

```sh
DJANGO_DEBUG=True uv run python manage.py check
```

Settings are read from process environment variables. `.env.example` documents the available settings, but `.env` files are not loaded automatically. Debug mode is off by default, and a secret key is required outside local debug mode.

## Current project layout

```text
config/                  Django settings and application entry points
contracts/slots/         Rust smart contract and tests
game/                    Game page, styles, and wallet JavaScript
manage.py                Django command-line entry point
pyproject.toml           Python dependency and project configuration
uv.lock                  Resolved dependency versions
package.json             Browser build and JavaScript tests
```

Build and check the contract with the Stellar CLI and Rust toolchain:

```sh
cargo test --workspace
stellar contract build
npm test
```

## Storage and TTL design

TTL (time to live) determines how many ledger closings a contract storage entry remains active. The initial design separates disposable recent results from durable statistics:

| Data | Storage | Reason |
| --- | --- | --- |
| Latest confirmed spin per player | Temporary | Useful for restoring the recent result after a refresh, but safe to discard after expiry. |
| Total points, spins, and winning spins per player | Persistent | Statistics should remain recoverable when a player returns. |
| Contract configuration | Instance, if needed | Small shared configuration belongs with the contract instance. |

The contract extends persistent statistics, instance, and code toward 518,400 ledgers when their remaining TTL drops below 120,960. The latest result is stored temporarily and extended toward 17,280 ledgers on a spin. Every target is capped by the network maximum; network minimum TTLs can make an entry live longer. Read-only getters do not extend TTL. These are ledger counts, not exact time promises.

Expired temporary entries cannot be restored. Expired persistent entries can be archived and restored; they must not be treated as new players with zero statistics. A missing recent-result entry will not erase cumulative statistics.

## Randomness and limitations

The current contract uses Soroban's built-in pseudorandom generator. Its seed is derived from network information, becomes public, and can be influenced by validators. In addition, a simple single-transaction game can be vulnerable to callers selectively aborting unfavorable outcomes.

This is a learning game with contract-enforced scoring, not a claim of gambling-grade or competition-grade fairness. A future version involving valuable rewards would need a separate randomness and settlement design.

Testnet uses free test XLM and is periodically reset. Contract deployments, accounts, and statistics on Testnet must not be treated as permanent.

## Deployment

The repository includes a [Render Blueprint](render.yaml) for a free Python web service. It serves Django through Gunicorn and static assets through WhiteNoise; no database is needed. The compiled browser bundle is committed so the Python host does not need Node.js. `.python-version` selects Python 3.13, and Render generates the Django secret key. The Blueprint was created from this public GitHub repository URL on `main`, without granting Render GitHub account access. Automatic deploys are unavailable with that connection method; use Render's manual sync and deploy controls after future code changes. [Render's Django deployment guide](https://render.com/docs/deploy-django) covers the Blueprint flow.

The public page, CSS, JavaScript, contract configuration, and health check loaded successfully. The remaining player check is to open the public URL in a regular browser with Varial on Testnet, approve a spin, and follow **Verify this spin** to inspect its transaction. If a custom domain is used, add it to `DJANGO_ALLOWED_HOSTS` and add its HTTPS origin to `DJANGO_CSRF_TRUSTED_ORIGINS` in Render. Testnet RPC and wallet requests come directly from the browser.

| Item | Current status |
| --- | --- |
| Network | Stellar Testnet |
| Contract address | `CCR2BKZMZ7RIEI57DFVQF4BVFUMV32UNG66BP4MTKKR5Z72ZB657RCH3` |
| Public frontend URL | [https://pura-vida-slots.onrender.com](https://pura-vida-slots.onrender.com) |
| Supported wallet | Varial browser extension on Testnet |

The [deployed contract](https://lab.stellar.org/r/testnet/contract/CCR2BKZMZ7RIEI57DFVQF4BVFUMV32UNG66BP4MTKKR5Z72ZB657RCH3) has been checked with a real Testnet spin: symbols `[0,3,3]` awarded 2 points and updated the player's statistics to one spin, one win, and two points. [Inspect that transaction](https://stellar.expert/explorer/testnet/tx/c001d14c64f082b7d4d9f671ad4040d1b087a8910b847dfdc40ff0cf3768e0cf).

A browser playtest with Varial on Testnet confirmed two consecutive spins, including recovery of a transaction after a page refresh. The interface showed the second spin as confirmed and the spin count advanced to two.

## Development milestones

- [x] Define the initial rules, stack, and storage design.
- [x] Create the project README.
- [x] Add the local Django foundation and casino-style game page.
- [x] Implement and test the Rust contract.
- [x] Test authorization, scoring, statistics, TTL renewal, and expiry behavior.
- [x] Integrate Varial and display confirmed contract results in the browser code.
- [x] Deploy and invoke the contract on Testnet.
- [x] Verify a real browser wallet spin.
- [x] Publish the Django application at a public URL and verify its page and assets.
- [ ] Verify a Varial spin from the public URL.

This assignment uses a new repository with at least 20 meaningful commits and all deliverable work on `main`.

## References

- [Stellar smart contracts](https://developers.stellar.org/docs/learn/fundamentals/contract-development/overview)
- [Soroban pseudorandom generator and its limitations](https://docs.rs/soroban-sdk/latest/soroban_sdk/prng/index.html)
- [Stellar storage types and TTL](https://developers.stellar.org/docs/build/guides/storage/choosing-the-right-storage)
- [Stellar networks and Testnet resets](https://developers.stellar.org/docs/networks)
- [Django documentation](https://docs.djangoproject.com/)
