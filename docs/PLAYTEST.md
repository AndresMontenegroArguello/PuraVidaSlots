# Test one spin in a browser

Use a regular browser with the [Varial extension](https://varialwallet.com/) installed. The Codex in-app browser cannot access that extension. This game is on **Stellar Testnet** and uses demo points. Do not use real XLM or a Mainnet account for the test.

1. Open Varial and select **Testnet** as its network. Unlock the wallet and copy its public `G...` address. Keep the recovery phrase and secret key private.
2. If that Testnet account has no test XLM, use Varial's **Fund with Friendbot** control if available. The game also shows a **Get free test XLM from Friendbot** link after you connect an unfunded wallet. Friendbot creates and funds Testnet accounts using their public `G...` address. Wait until Varial shows the Testnet balance, then click **Check wallet again** in the game.
3. In this repository, run `uv sync`, `npm ci`, and `npm run build`. Start Django with `DJANGO_DEBUG=True STELLAR_CONTRACT_ID=CCR2BKZMZ7RIEI57DFVQF4BVFUMV32UNG66BP4MTKKR5Z72ZB657RCH3 uv run python manage.py runserver`.
4. Open <http://127.0.0.1:8000/> in the **same browser** as Varial. Click **Connect Varial** and approve the site's request to see your public address. The page should show a shortened wallet address and your current Testnet statistics.
5. Click **Spin**. Read the fee shown on the page and in Varial, then approve the Testnet transaction. Do not approve it if the wallet shows Mainnet or an unexpected action.
6. Wait for the reels to show the confirmed result. The spin count should increase by one. Click **Verify this spin** and check that the Stellar Expert page shows a successful Testnet transaction.
7. Refresh the game. Your score should reload from the contract. The latest result should also reload while its temporary storage entry remains alive.

If something fails, record the exact message shown under the buttons, the step number, and whether Varial displayed a popup. A screenshot is useful. Never send a recovery phrase, secret key, or signed transaction to troubleshoot.
