import Redis from "ioredis";
import { REDIS_URL } from "./config.js";

export const redis = new Redis(REDIS_URL);

export const STREAM_KEY = "match-requests-stream";
export const GROUP_NAME = "match-workers";

/** Creates the consumer group if it doesn't exist yet. Safe to call on every worker/API boot. */
export async function ensureConsumerGroup(): Promise<void> {
  try {
    // Start from 0 so messages published before the first worker boots
    // (e.g. API started first) are still delivered. BUSYGROUP means the
    // group already exists and this is a no-op.
    await redis.xgroup("CREATE", STREAM_KEY, GROUP_NAME, "0", "MKSTREAM");
  } catch (err) {
    if (err instanceof Error && err.message.includes("BUSYGROUP")) {
      return; // group already exists — fine
    }
    throw err;
  }
}

export async function publishMatchRequestEvent(
  matchRequestId: string,
  clientId: string
): Promise<string | null> {
  return redis.xadd(STREAM_KEY, "*", "matchRequestId", matchRequestId, "clientId", clientId);
}