// A minimal client for the Simply360 public /v1 API, built on global fetch
// (Node 18+). Zero dependencies on purpose.
//
// SDK NOTE: when @simply360/sdk is published to npm, prefer it — it is a
// typed client over this same /v1 API and supports Idempotency-Key headers
// first-class. The swap-in point is this file: keep the two exported
// function signatures and replace the fetch bodies with SDK calls.

async function request(config, path, { method, body, idempotencyKey }) {
  const headers = {
    Authorization: `Bearer ${config.simply360ApiKey}`,
    "Content-Type": "application/json",
  };
  // Idempotency-Key tells Simply360 "this exact operation may be retried;
  // do not apply it twice." Combined with a stable key per source record
  // (see giftIdempotencyKey) it makes webhook retries and replays safe.
  if (idempotencyKey) headers["Idempotency-Key"] = idempotencyKey;

  const response = await fetch(`${config.simply360ApiBaseUrl}${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!response.ok) {
    const text = await response.text().catch(() => "");
    throw new Error(
      `Simply360 API ${method} ${path} failed: ${response.status} ${text}`
    );
  }
  return response.status === 204 ? null : response.json();
}

// The proven idempotency-key format for a synced gift: the Zeffy payment id
// plus what the record is. Retrying the same donation — webhook redelivery,
// a replay, a crash-and-restart — always produces the same key, so the gift
// is created once and only once.
export function giftIdempotencyKey(zeffyPaymentId) {
  return `${zeffyPaymentId}:gift`;
}

export function upsertGift(config, gift, zeffyPaymentId) {
  return request(config, "/gifts", {
    method: "POST",
    body: gift,
    idempotencyKey: giftIdempotencyKey(zeffyPaymentId),
  });
}

export function upsertContact(config, contact, zeffyContactId) {
  return request(config, "/people", {
    method: "POST",
    body: contact,
    idempotencyKey: `${zeffyContactId}:person`,
  });
}
