# Simply360 + Zeffy — Integration Starter

A minimal, open-source reference implementation for syncing **Zeffy**
donations into **Simply360**: Zeffy donors become Simply360 **People**,
and Zeffy donations become Simply360 **Gifts**, with the Zeffy IDs stored
on the records so every later sync lands in the same place.

> **Disclaimer:** This project is an independent starter maintained by
> Solve IT Simply LLC. It is **not affiliated with, endorsed by, or
> sponsored by Zeffy**. "Zeffy" is used only to describe what the
> integration connects to.

Licensed under the [Apache License 2.0](LICENSE).

## Why plain Node?

The starter is plain Node.js (18+) with **zero dependencies** — no build
step, no framework, nothing to install beyond Node itself. Clone, set two
environment variables, run. TypeScript and framework versions are welcome
as forks; the reference stays as small as possible so the safety-critical
parts (signature verification, idempotency) are easy to audit.

## How the sync flows

```
Zeffy ──webhook (signed)──▶ this receiver ──/v1 API──▶ Simply360
                              │                          People + Gifts
                              ├─ verify HMAC signature
                              ├─ dedupe on event id
                              └─ upsert with Idempotency-Key
```

1. **Webhook-first.** Zeffy POSTs each event to `/webhooks/zeffy`. Zeffy
   signs deliveries with an HMAC in the `Zeffy-Signature` header; the
   receiver verifies it over the raw body before doing anything else,
   and rejects (401) anything that does not verify.
2. **Donation events** (of Zeffy's 7 webhook event types, the donation /
   payment ones) upsert the donor as a Person, then the donation as a
   Gift. Other event types are acknowledged and logged, not error-looped.
3. **Polling fallback.** If you cannot receive inbound webhooks, poll
   Zeffy's API for donations since your last watermark and feed them
   through the same upsert functions. Respect Zeffy's limits
   (100 requests/min, 20/sec). Because writes are keyed by stored Zeffy
   IDs and Idempotency-Keys, polling and webhooks converge on the same
   records instead of duplicating them.

## Idempotency design (the part to get right)

Zeffy retries webhook deliveries, and networks fail mid-write, so this
starter assumes every event can arrive more than once and defends at
three layers:

- **Event dedupe:** Zeffy keeps an event's `id` stable across retries.
  The receiver records processed event IDs and acknowledges duplicates
  with 200 without re-applying them. (The starter's ledger is in-memory;
  swap in durable storage before production use — see
  `src/webhookReceiver.js`.)
- **Write idempotency:** every Gift write to Simply360 carries the header
  `Idempotency-Key: <zeffy payment id>:gift`. A retry, replay, or
  crash-restart produces the same key, so the gift is created once.
- **Upsert by source ID:** donors and gifts are matched on their stored
  Zeffy IDs (`Zeffy contact ID`, `Zeffy payment ID`), so re-syncing
  updates the existing record instead of creating a duplicate.

## Setup

```bash
git clone <this repo>
cd simply360-zeffy-starter
cp .env.example .env   # then fill in YOUR OWN values
npm start
```

Environment variables (see `.env.example`):

| Variable | What it is |
|---|---|
| `ZEFFY_WEBHOOK_SECRET` | The signing secret Zeffy shows in your webhook settings. |
| `SIMPLY360_API_KEY` | A Simply360 API key for the team you are syncing into. |
| `SIMPLY360_API_BASE_URL` | Defaults to `https://api.simply360.app/v1`. |
| `PORT` | Defaults to `3000`. |

Then, in Zeffy's webhook settings, point a webhook at
`https://<your-host>/webhooks/zeffy` and subscribe to the donation events.

Your Simply360 team needs the Zeffy ID fields on its People and Gifts
collections (Zeffy contact ID, Zeffy payment ID, and whichever sync
bookkeeping fields you want) so the upserts have somewhere to land.

## Tests

```bash
npm test
```

Fully offline, using Node's built-in test runner: the suite signs the
synthetic fixture in `fixtures/` with a test-only secret and exercises
the real receiver — valid signature syncs once, a redelivered event ID
is acknowledged but not re-applied, a tampered body is rejected, and the
Idempotency-Key format is pinned.

## A note on the Simply360 SDK

This starter codes against the public `/v1` REST API with `fetch`, so
it stays dependency-free. The official typed client, `@simply360/sdk`,
is published on npm (`npm install @simply360/sdk`) and is the preferred
client for production integrations: it covers the same API with
first-class Idempotency-Key support. The swap-in point is isolated in
`src/simply360Client.js`.

## Contributing

Fork + pull request — see [CONTRIBUTING.md](CONTRIBUTING.md). Synthetic
test data only; never commit credentials.
