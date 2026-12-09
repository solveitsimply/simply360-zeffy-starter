import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

import { computeSignature, verifySignature } from "../src/zeffySignature.js";
import { createEventLedger, handleWebhook } from "../src/webhookReceiver.js";
import { giftIdempotencyKey } from "../src/simply360Client.js";

// Fully offline: the Simply360 client is stubbed, the fixture is synthetic,
// and the signing secret below is a test-only string, not a real credential.
const TEST_SECRET = "test-only-webhook-secret-not-a-real-value";

const here = dirname(fileURLToPath(import.meta.url));
const rawBody = readFileSync(
  join(here, "..", "fixtures", "sample-webhook-payload.json"),
  "utf8"
);

const config = { zeffyWebhookSecret: TEST_SECRET };

function stubClient() {
  const calls = [];
  return {
    calls,
    async syncDonor(_config, donor) {
      calls.push(["syncDonor", donor.id]);
    },
    async upsertGift(_config, gift, paymentId) {
      calls.push(["upsertGift", gift.zeffyPaymentId, giftIdempotencyKey(paymentId)]);
    },
  };
}

test("a correctly signed event verifies and syncs the gift once", async () => {
  const client = stubClient();
  const result = await handleWebhook(
    config,
    { rawBody, signatureHeader: computeSignature(rawBody, TEST_SECRET) },
    { ledger: createEventLedger(), client }
  );
  assert.equal(result.status, 200);
  assert.deepEqual(client.calls, [
    ["syncDonor", "zeffy-contact-SYNTHETIC-0001"],
    [
      "upsertGift",
      "zeffy-payment-SYNTHETIC-0001",
      "zeffy-payment-SYNTHETIC-0001:gift",
    ],
  ]);
});

test("a redelivery of the same event id is acknowledged but not re-applied", async () => {
  const client = stubClient();
  const ledger = createEventLedger();
  const signatureHeader = computeSignature(rawBody, TEST_SECRET);
  const first = await handleWebhook(config, { rawBody, signatureHeader }, { ledger, client });
  const second = await handleWebhook(config, { rawBody, signatureHeader }, { ledger, client });
  assert.equal(first.status, 200);
  assert.equal(second.status, 200);
  assert.match(second.outcome, /duplicate/);
  assert.equal(client.calls.length, 2, "gift must be written exactly once");
});

test("a tampered body fails signature verification and writes nothing", async () => {
  const client = stubClient();
  const signatureHeader = computeSignature(rawBody, TEST_SECRET);
  const tampered = rawBody.replace("5000", "500000");
  const result = await handleWebhook(
    config,
    { rawBody: tampered, signatureHeader },
    { ledger: createEventLedger(), client }
  );
  assert.equal(result.status, 401);
  assert.equal(client.calls.length, 0);
});

test("a missing signature header is rejected", async () => {
  const result = await handleWebhook(
    config,
    { rawBody, signatureHeader: undefined },
    { ledger: createEventLedger(), client: stubClient() }
  );
  assert.equal(result.status, 401);
});

test("verifySignature rejects a signature made with the wrong secret", () => {
  const good = computeSignature(rawBody, TEST_SECRET);
  assert.equal(verifySignature(rawBody, good, TEST_SECRET), true);
  assert.equal(verifySignature(rawBody, good, "some-other-secret"), false);
});

test("the gift idempotency key follows the proven format", () => {
  assert.equal(giftIdempotencyKey("zeffy-payment-123"), "zeffy-payment-123:gift");
});
