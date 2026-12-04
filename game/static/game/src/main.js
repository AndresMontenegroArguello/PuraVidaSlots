import { GameClient } from "./stellar-client.js";
import {
  SYMBOLS, errorMessage, formatCount, formatFee, parsePending,
  pendingExpiredWithoutInclusion, pendingKey, shortAddress, transactionUrl,
} from "./helpers.mjs";

const config = JSON.parse(document.querySelector("#stellar-config").textContent);
const elements = {
  connect: document.querySelector("#connect"),
  spin: document.querySelector("#spin"),
  status: document.querySelector("#controls-status"),
  fund: document.querySelector("#fund-wallet"),
  wallet: document.querySelector("#wallet"),
  result: document.querySelector("#result"),
  reels: document.querySelector("#reels"),
  symbols: [...document.querySelectorAll("[data-symbol]")],
  symbolNames: [...document.querySelectorAll("[data-symbol-name]")],
  verify: document.querySelector("#verify-spin"),
  points: document.querySelector("#total-points"),
  spins: document.querySelector("#total-spins"),
  wins: document.querySelector("#winning-spins"),
};

let client;
let player = null;
let funded = false;
let busy = false;
let pending = null;
let pendingIssue = false;

function status(message) {
  elements.status.textContent = message;
}

function displayStats(stats) {
  elements.points.textContent = formatCount(stats.total_points);
  elements.spins.textContent = formatCount(stats.total_spins);
  elements.wins.textContent = formatCount(stats.winning_spins);
}

function displaySpin(spin, hash = null) {
  spin.symbols.forEach((value, index) => {
    elements.symbols[index].textContent = SYMBOLS[value].glyph;
    elements.symbolNames[index].textContent = SYMBOLS[value].name;
  });
  elements.reels.setAttribute("aria-label", `Confirmed spin ${spin.spin_id}: ${spin.symbols.map((x) => SYMBOLS[x].name).join(", ")}. ${spin.points} points.`);
  elements.result.textContent = spin.points === 10
    ? "Jackpot! Three of a kind · +10 points"
    : spin.points === 2
      ? "A pair! · +2 points"
      : "No match this time · +0 points";
  displayStats(spin);
  elements.verify.hidden = !hash;
  if (hash) elements.verify.href = transactionUrl(config.explorerBase, hash);
}

function setBusy(next) {
  busy = next;
  elements.connect.disabled = next;
  elements.spin.disabled = next || pendingIssue || !player || !funded || !client?.contract;
  elements.spin.textContent = pending ? "Check pending spin" : "Spin";
  elements.reels.classList.toggle("waiting", next);
}

function rememberPending(value) {
  pending = value;
  localStorage.setItem(pendingKey(config, player), JSON.stringify(value));
  elements.spin.textContent = "Check pending spin";
}

function clearPending() {
  localStorage.removeItem(pendingKey(config, player));
  pending = null;
  elements.spin.textContent = "Spin";
}

async function reconcilePending() {
  if (!pending) return "none";
  const response = await client.lookup(pending.hash);
  if (response.status === "SUCCESS") {
    const hash = pending.hash;
    const result = client.decodeConfirmed(response);
    displaySpin(result, hash);
    clearPending();
    status(`Spin #${result.spin_id} confirmed on Stellar Testnet.`);
    return "confirmed";
  }
  if (response.status === "FAILED") {
    clearPending();
    status("The network rejected that spin. Your game score was not updated; you may try again.");
    return "failed";
  }
  if (pendingExpiredWithoutInclusion(pending, response)) {
    clearPending();
    status("The earlier transaction expired without appearing in the network history. You can spin again.");
    return "expired";
  }
  status("The earlier spin is still pending or its status is unknown. Check again before trying another spin.");
  return "pending";
}

async function pollPending() {
  for (let attempt = 0; attempt < 15 && pending; attempt += 1) {
    await reconcilePending();
    if (!pending) return;
    await new Promise((resolve) => setTimeout(resolve, 1500));
  }
}

async function connect() {
  if (!client || busy) return;
  player = null;
  pending = null;
  funded = false;
  elements.fund.hidden = true;
  elements.wallet.textContent = "Wallet disconnected";
  elements.connect.textContent = "Connect Varial";
  setBusy(true);
  try {
    const address = await client.connect();
    player = address;
    elements.wallet.textContent = `Wallet ${shortAddress(address)}`;
    elements.connect.textContent = "Reconnect wallet";
    try {
      pending = parsePending(localStorage.getItem(pendingKey(config, player)));
    } catch (cause) {
      status(errorMessage(cause));
      pendingIssue = true;
      return;
    }
    let pendingOutcome = null;
    if (pending) {
      status("Checking your earlier spin before allowing another…");
      pendingOutcome = await reconcilePending();
    }
    if (!pending) {
      const stats = await client.readStats(player);
      displayStats(stats);
      const last = await client.readLastSpin(player);
      if (last && pendingOutcome !== "confirmed") displaySpin(last);
      funded = true;
      elements.connect.textContent = "Reconnect wallet";
      if (!pendingOutcome) {
        status("Ready to spin. Each spin needs a wallet approval and a little test XLM for network fees.");
      }
    }
  } catch (cause) {
    if (cause?.code === "UNFUNDED" && player) {
      elements.fund.href = `https://friendbot.stellar.org/?addr=${encodeURIComponent(player)}`;
      elements.fund.hidden = false;
      elements.connect.textContent = "Check wallet again";
      status("This Testnet wallet needs free test XLM. Open the Friendbot link below, then click Check wallet again.");
    } else {
      status(errorMessage(cause));
    }
  } finally {
    setBusy(false);
  }
}

async function spin() {
  if (!client || !player || busy) return;
  setBusy(true);
  try {
    if (pending) {
      await reconcilePending();
      return;
    }
    status("Preparing your spin on Stellar Testnet…");
    const prepared = await client.prepareSpin(player);
    status(`Approve the spin in Varial. Estimated maximum fee: ${formatFee(prepared.fee)} test XLM.`);
    const signed = await client.sign(player, prepared);
    rememberPending({
      hash: signed.hash,
      expiresAt: prepared.expiresAt,
      submissionLedger: prepared.submissionLedger,
    });
    status("Submitting the signed spin to Stellar…");
    await client.send(player, signed.signed);
    status("Waiting for network confirmation…");
    await pollPending();
  } catch (cause) {
    status(pending
      ? `Submission status is uncertain: ${errorMessage(cause)} Check this pending spin before trying again.`
      : errorMessage(cause));
  } finally {
    setBusy(false);
  }
}

try {
  client = new GameClient(config);
  if (!client.contract) {
    elements.connect.disabled = true;
    status("The Testnet contract has not been deployed or configured yet. Wallet play will open after deployment.");
  } else {
    status("Connect Varial on Testnet to play. Demo points have no monetary value.");
  }
} catch (cause) {
  elements.connect.disabled = true;
  status(errorMessage(cause));
}

elements.connect.addEventListener("click", connect);
elements.spin.addEventListener("click", spin);
