export const SYMBOLS = Object.freeze([
  { name: "Coconut", glyph: "🥥" },
  { name: "Sloth", glyph: "🦥" },
  { name: "Coffee", glyph: "☕" },
  { name: "Volcano", glyph: "🌋" },
]);

const MAX_U64 = 18446744073709551615n;

function field(value, key) {
  return value instanceof Map ? value.get(key) : value?.[key];
}

export function unsignedString(value, name = "value") {
  if (typeof value === "number" && !Number.isSafeInteger(value)) {
    throw new Error(`The contract returned an invalid ${name}.`);
  }
  if (!/^[0-9]+$/.test(String(value))) {
    throw new Error(`The contract returned an invalid ${name}.`);
  }
  const number = BigInt(value);
  if (number > MAX_U64) throw new Error(`The contract returned an invalid ${name}.`);
  return number.toString();
}

export function normalizeStats(value) {
  const stats = Object.fromEntries(
    ["total_points", "total_spins", "winning_spins"].map((key) => [
      key, unsignedString(field(value, key), key),
    ]),
  );
  if (BigInt(stats.winning_spins) > BigInt(stats.total_spins)) {
    throw new Error("The contract returned inconsistent player statistics.");
  }
  return stats;
}

export function normalizeSpin(value) {
  const symbols = field(value, "symbols");
  const points = Number(field(value, "points"));
  if (!Array.isArray(symbols) || symbols.length !== 3 ||
      symbols.some((symbol) => !Number.isInteger(symbol) || symbol < 0 || symbol >= SYMBOLS.length) ||
      ![0, 2, 10].includes(points)) {
    throw new Error("The confirmed spin has an unexpected result format.");
  }
  return {
    ...normalizeStats(value),
    symbols,
    points,
    spin_id: unsignedString(field(value, "spin_id"), "spin ID"),
    ledger: unsignedString(field(value, "ledger"), "ledger"),
  };
}

export function formatCount(value) {
  return BigInt(value).toLocaleString("en-US");
}

export function shortAddress(address) {
  return `${address.slice(0, 6)}…${address.slice(-6)}`;
}

export function formatFee(stroops) {
  const amount = BigInt(stroops);
  const fraction = (amount % 10000000n).toString().padStart(7, "0").replace(/0+$/, "");
  return `${amount / 10000000n}${fraction ? `.${fraction}` : ""}`;
}

export function errorMessage(error) {
  if (typeof error === "string") return error.slice(0, 400);
  return String(error?.message || error?.detail || "The request could not be completed. Please try again.").slice(0, 400);
}

export function pendingKey(config, wallet) {
  return `pura-vida-slots:pending:v1:${config.networkPassphrase}:${config.contractId}:${wallet}`;
}

export function transactionHashHex(bytes) {
  if (!(bytes instanceof Uint8Array) || bytes.length !== 32) {
    throw new Error("The wallet returned an invalid transaction hash.");
  }
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function savedHashHex(hash) {
  if (typeof hash !== "string") throw new Error("Invalid saved transaction hash.");
  if (/^[a-f0-9]{64}$/i.test(hash)) return hash.toLowerCase();

  // Older browser builds called Uint8Array.toString("hex"), which instead
  // saved 32 comma-separated decimal bytes. Recover that transaction hash.
  const bytes = hash.split(",");
  if (bytes.length === 32 && bytes.every((part) => /^(0|[1-9][0-9]{0,2})$/.test(part) && Number(part) <= 255)) {
    return transactionHashHex(Uint8Array.from(bytes.map(Number)));
  }
  throw new Error("Invalid saved transaction hash.");
}

export function parsePending(serialized) {
  if (!serialized) return null;
  const value = JSON.parse(serialized);
  if (!value || typeof value !== "object" || Array.isArray(value) ||
      !Number.isSafeInteger(value.expiresAt) || value.expiresAt <= 0 ||
      !Number.isSafeInteger(value.submissionLedger) || value.submissionLedger <= 0) {
    throw new Error("The saved pending spin could not be read. Please inspect your recent wallet transactions before playing again.");
  }
  try {
    return { ...value, hash: savedHashHex(value.hash) };
  } catch {
    throw new Error("The saved pending spin could not be read. Please inspect your recent wallet transactions before playing again.");
  }
}

// A local clock timeout alone never establishes that a transaction failed.
// The RPC must have passed its time bound and still cover the submission ledger.
export function pendingExpiredWithoutInclusion(pending, response) {
  const oldest = Number(response.oldestLedger);
  const latest = Number(response.latestLedger);
  const closedAt = Number(response.latestLedgerCloseTime);
  return response.status === "NOT_FOUND" &&
    Number.isSafeInteger(oldest) && oldest > 0 &&
    Number.isSafeInteger(latest) && latest >= pending.submissionLedger &&
    oldest <= pending.submissionLedger &&
    Number.isFinite(closedAt) && closedAt > pending.expiresAt + 15;
}

export function transactionUrl(explorerBase, hash) {
  if (!/^[a-f0-9]{64}$/i.test(hash)) throw new Error("Invalid transaction hash.");
  const base = new URL(explorerBase);
  if (base.protocol !== "https:") throw new Error("An HTTPS explorer URL is required.");
  return `${base.href.replace(/\/$/, "")}/tx/${hash}`;
}
