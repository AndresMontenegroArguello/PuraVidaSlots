import test from "node:test";
import assert from "node:assert/strict";
import {
  formatFee, normalizeSpin, normalizeStats, parsePending,
  pendingExpiredWithoutInclusion, pendingKey, transactionHashHex, transactionUrl,
} from "./helpers.mjs";

test("u64 statistics preserve precision and reject unsafe numbers", () => {
  assert.equal(normalizeStats({ total_points: 9007199254740993n, total_spins: 2n, winning_spins: 1n }).total_points, "9007199254740993");
  assert.throws(() => normalizeStats({ total_points: 9007199254740993, total_spins: 2, winning_spins: 1 }));
  assert.throws(() => normalizeStats({ total_points: 0, total_spins: 1, winning_spins: 2 }));
});

test("only complete contract results with supported symbols are displayed", () => {
  const spin = { spin_id: 1n, symbols: [0, 1, 2], points: 0, total_points: 0n, total_spins: 1n, winning_spins: 0n, ledger: 100 };
  assert.deepEqual(normalizeSpin(spin).symbols, [0, 1, 2]);
  assert.throws(() => normalizeSpin({ ...spin, symbols: [0, 4, 2] }));
  assert.throws(() => normalizeSpin({ ...spin, symbols: [0, 1] }));
  assert.throws(() => normalizeSpin({ ...spin, points: 100 }));
  assert.throws(() => normalizeSpin({ symbols: [0, 1, 2], points: 0 }));
});

test("unknown pending spins remain blocked unless RPC proves expiry within its history", () => {
  const pending = { hash: "a".repeat(64), expiresAt: 1000, submissionLedger: 90 };
  const response = { status: "NOT_FOUND", oldestLedger: 10, latestLedger: 110, latestLedgerCloseTime: "1016" };
  assert.equal(pendingExpiredWithoutInclusion(pending, response), true);
  assert.equal(pendingExpiredWithoutInclusion(pending, { ...response, latestLedgerCloseTime: "999" }), false);
  assert.equal(pendingExpiredWithoutInclusion(pending, { ...response, oldestLedger: 91 }), false);
  assert.equal(pendingExpiredWithoutInclusion(pending, { status: "NOT_FOUND" }), false);
  assert.equal(pendingExpiredWithoutInclusion(pending, { ...response, status: "SUCCESS" }), false);
  assert.equal(pendingExpiredWithoutInclusion(pending, { ...response, latestLedger: 89 }), false);
});

test("pending records are validated and scoped to network, contract and wallet", () => {
  const pending = { hash: "b".repeat(64), expiresAt: 1000, submissionLedger: 90 };
  assert.deepEqual(parsePending(JSON.stringify(pending)), pending);
  assert.throws(() => parsePending('{"hash":"broken"}'));
  assert.notEqual(pendingKey({ networkPassphrase: "test", contractId: "A" }, "one"), pendingKey({ networkPassphrase: "test", contractId: "A" }, "two"));
  assert.notEqual(pendingKey({ networkPassphrase: "test", contractId: "A" }, "one"), pendingKey({ networkPassphrase: "test", contractId: "B" }, "one"));
});

test("browser transaction hashes are hex and legacy pending hashes can be recovered", () => {
  const bytes = Uint8Array.from(Array.from({ length: 32 }, (_, index) => index * 8));
  const expected = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
  assert.equal(transactionHashHex(bytes), expected);
  assert.equal(expected.length, 64);
  assert.deepEqual(parsePending(JSON.stringify({ hash: bytes.toString(), expiresAt: 1000, submissionLedger: 90 })), {
    hash: expected, expiresAt: 1000, submissionLedger: 90,
  });
  assert.throws(() => transactionHashHex(new Uint8Array(31)));
  assert.throws(() => parsePending(JSON.stringify({ hash: `${bytes.toString()},300`, expiresAt: 1000, submissionLedger: 90 })));
});

test("fees format exactly and explorer links cannot become executable URLs", () => {
  assert.equal(formatFee("100"), "0.00001");
  assert.equal(formatFee("12345678"), "1.2345678");
  assert.equal(transactionUrl("https://stellar.expert/explorer/testnet/", "a".repeat(64)), `https://stellar.expert/explorer/testnet/tx/${"a".repeat(64)}`);
  assert.throws(() => transactionUrl("javascript:alert(1)", "a".repeat(64)));
});
