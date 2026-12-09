import { verifySignature } from "./zeffySignature.js";
import { upsertGift } from "./simply360Client.js";
import { syncDonor } from "./contactUpsert.js";

// The webhook receiver. The order of operations is the safety story:
//
//   1. Read the RAW body (signature is computed over the exact bytes).
//   2. Verify the Zeffy-Signature HMAC. Fail closed: no verification, no
//      processing, 401.
//   3. Dedupe on the event `id`. Zeffy keeps the event id stable across
//      retries, and Zeffy retries deliveries — so the same event WILL
//      arrive more than once. Acknowledge duplicates with 200 and skip.
//   4. Apply the change, upserting by source ID with a stable
//      Idempotency-Key, so even a crash between "applied" and "marked
//      seen" replays safely instead of duplicating a gift.
//
// Zeffy sends 7 webhook event types; this starter handles the donation
// events that create gifts and treats the rest as acknowledged no-ops,
// which is the correct posture: unknown types should be logged, not
// error-looped (a 5xx makes Zeffy retry harder).

const GIFT_EVENT_TYPES = new Set([
  "donation.created",
  "donation.succeeded",
  "payment.succeeded",
]);

// In-memory dedupe set. Right-sized for a starter: it survives retries
// within a run. Before production use, back this with durable storage
// (a table keyed by event id) so a restart cannot reopen the replay
// window. The Idempotency-Key on the Simply360 write is the second line
// of defence and covers exactly that gap.
export function createEventLedger() {
  const seen = new Set();
  return {
    has: (eventId) => seen.has(eventId),
    record: (eventId) => seen.add(eventId),
  };
}

export function mapDonationToGift(event) {
  const donation = event.data ?? {};
  return {
    amount: donation.amount,
    currency: donation.currency ?? "AUD",
    date: donation.createdAt ?? event.createdAt ?? null,
    donorEmail: donation.donor?.email ?? null,
    // The Zeffy payment ID is stored on the Gift (the team's
    // "Zeffy payment ID" field, unique) — it is both the dedupe anchor
    // on the Simply360 side and the source of the Idempotency-Key.
    zeffyPaymentId: donation.paymentId ?? donation.id,
  };
}

// Pure-ish core: takes the raw body + signature header and returns an
// HTTP status plus what happened. Keeping this separate from the HTTP
// plumbing is what lets the test suite exercise the full verification
// and dedupe path offline, with the Simply360 client stubbed.
export async function handleWebhook(
  config,
  { rawBody, signatureHeader },
  { ledger, client } = {}
) {
  const seen = ledger ?? createEventLedger();
  const api = client ?? { upsertGift, syncDonor };

  if (!verifySignature(rawBody, signatureHeader, config.zeffyWebhookSecret)) {
    return { status: 401, outcome: "rejected: bad signature" };
  }

  let event;
  try {
    event = JSON.parse(rawBody);
  } catch {
    return { status: 400, outcome: "rejected: body is not JSON" };
  }
  if (!event.id) {
    return { status: 400, outcome: "rejected: event has no id" };
  }

  if (seen.has(event.id)) {
    return { status: 200, outcome: "duplicate: already processed" };
  }

  if (GIFT_EVENT_TYPES.has(event.type)) {
    const gift = mapDonationToGift(event);
    if (event.data?.donor) {
      await api.syncDonor(config, event.data.donor);
    }
    await api.upsertGift(config, gift, gift.zeffyPaymentId);
    seen.record(event.id);
    return { status: 200, outcome: `gift synced for event ${event.id}` };
  }

  // Acknowledge event types this starter does not map yet.
  seen.record(event.id);
  return { status: 200, outcome: `ignored event type: ${event.type}` };
}
