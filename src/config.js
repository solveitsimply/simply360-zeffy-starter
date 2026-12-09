// Configuration comes from environment variables ONLY.
// There are deliberately no defaults for secrets: if a required value is
// missing, the process refuses to start rather than running in an
// unverified or unauthenticated mode.

const REQUIRED = ["ZEFFY_WEBHOOK_SECRET", "SIMPLY360_API_KEY"];

export function loadConfig(env = process.env) {
  const missing = REQUIRED.filter((name) => !env[name]);
  if (missing.length > 0) {
    throw new Error(
      `Missing required environment variables: ${missing.join(", ")}. ` +
        "Copy .env.example to .env and fill in your own values."
    );
  }
  return {
    zeffyWebhookSecret: env.ZEFFY_WEBHOOK_SECRET,
    simply360ApiKey: env.SIMPLY360_API_KEY,
    simply360ApiBaseUrl:
      env.SIMPLY360_API_BASE_URL ?? "https://api.simply360.app/v1",
    port: Number(env.PORT ?? 3000),
  };
}
