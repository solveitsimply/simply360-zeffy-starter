import { createServer } from "node:http";
import { loadConfig } from "./config.js";
import { createEventLedger, handleWebhook } from "./webhookReceiver.js";

// Entry point: a single-endpoint HTTP server.
//   POST /webhooks/zeffy   — the URL you give Zeffy in its webhook settings.
//
// POLLING FALLBACK: webhooks are the primary path. If your host cannot
// receive inbound webhooks, poll Zeffy's API instead (respect its limits:
// 100 requests/min, 20/sec), fetch donations since your last watermark,
// and feed each one through the same upsert functions used here — the
// stored Zeffy IDs and Idempotency-Keys make webhook and polling writes
// converge on the same records instead of duplicating them.

const config = loadConfig();
const ledger = createEventLedger();

const server = createServer((req, res) => {
  if (req.method !== "POST" || req.url !== "/webhooks/zeffy") {
    res.writeHead(404).end();
    return;
  }
  const chunks = [];
  req.on("data", (chunk) => chunks.push(chunk));
  req.on("end", async () => {
    const rawBody = Buffer.concat(chunks).toString("utf8");
    try {
      const { status, outcome } = await handleWebhook(
        config,
        { rawBody, signatureHeader: req.headers["zeffy-signature"] },
        { ledger }
      );
      console.log(`[zeffy webhook] ${status} — ${outcome}`);
      res.writeHead(status, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ outcome }));
    } catch (error) {
      // A 500 invites Zeffy to retry, which is safe here: dedupe +
      // idempotency keys mean the retry cannot double-apply the gift.
      console.error("[zeffy webhook] handler error:", error);
      res.writeHead(500, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ outcome: "error: will retry" }));
    }
  });
});

server.listen(config.port, () => {
  console.log(`Zeffy webhook receiver listening on port ${config.port}`);
});
