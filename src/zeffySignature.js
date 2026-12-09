import { createHmac, timingSafeEqual } from "node:crypto";

// Zeffy signs every webhook with an HMAC in the `Zeffy-Signature` header.
// Verifying it is the ONLY way to know a delivery really came from Zeffy:
// the endpoint is public, so anyone can POST a plausible-looking payload.
// Never process an event whose signature does not verify.
//
// The signature is computed over the RAW request body, exactly as received.
// Parsing and re-serialising the JSON first would change the bytes and
// break verification — that is why the receiver reads the body as a string
// before it ever calls JSON.parse.

export function computeSignature(rawBody, secret) {
  return createHmac("sha256", secret).update(rawBody, "utf8").digest("hex");
}

export function verifySignature(rawBody, signatureHeader, secret) {
  if (!signatureHeader || typeof signatureHeader !== "string") return false;
  const expected = Buffer.from(computeSignature(rawBody, secret), "utf8");
  const provided = Buffer.from(signatureHeader.trim(), "utf8");
  // timingSafeEqual throws on length mismatch; the length check first is
  // safe (signature length is not secret) and keeps the compare constant-time
  // for genuine candidates, so the endpoint is not a timing oracle.
  if (expected.length !== provided.length) return false;
  return timingSafeEqual(expected, provided);
}
