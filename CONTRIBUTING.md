# Contributing

Thanks for helping improve this starter. It is deliberately small: the goal
is a correct, safe reference integration that others can fork and grow,
not a framework.

## How to contribute

1. **Fork** the repository and create a branch for your change.
2. Make the change, keeping the safety properties intact (see below).
3. Run the tests: `npm test` — they run fully offline.
4. Open a **pull request** against the main repository with a short
   description of what changed and why.

## Non-negotiables

- **No credentials, ever.** No real API keys, webhook secrets, or tokens in
  code, fixtures, tests, issues, or PR descriptions. Configuration comes
  from environment variables only. Test data is synthetic — invent names,
  use `example.invalid` emails, and prefix fake IDs with `SYNTHETIC`.
- **Signature verification stays fail-closed.** A webhook that does not
  verify is never processed.
- **Idempotency is a feature, not an optimisation.** Dedupe on the Zeffy
  event `id` and the `"<zeffy payment id>:gift"` Idempotency-Key format
  must survive any refactor; if you change them, the tests must prove the
  new behaviour is at least as safe.
- **Respect Zeffy's API limits** (100 requests/min, 20/sec) in any polling
  or backfill code.

## Scope

Bug fixes, mapping improvements for additional Zeffy event types, and a
durable event-ledger implementation are all welcome. Large architectural
additions are better discussed in an issue first.
