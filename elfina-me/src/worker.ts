import { randomUUID } from "node:crypto";
import { redis, STREAM_KEY, GROUP_NAME, ensureConsumerGroup } from "./stream.js";
import { getClientPreferences, updateMatchRequestStatus, saveMatches } from "./db.js";
import { getCachedTherapists } from "./therapistCache.js";
import { rankTherapists } from "./scoring.js";

const CONSUMER_NAME = `worker-${process.pid}-${randomUUID().slice(0, 8)}`;

type StreamReadResult = [streamName: string, entries: [id: string, fields: string[]][]][] | null;

function fieldsToObject(fields: string[]): Record<string, string> {
  const obj: Record<string, string> = {};
  for (let i = 0; i < fields.length; i += 2) {
    obj[fields[i]!] = fields[i + 1]!;
  }
  return obj;
}

async function processMessage(matchRequestId: string, clientId: string): Promise<void> {
  await updateMatchRequestStatus(matchRequestId, "processing");

  const client = await getClientPreferences(clientId);
  if (!client) {
    await updateMatchRequestStatus(matchRequestId, "failed");
    console.error(`[${CONSUMER_NAME}] no preferences found for client ${clientId}`);
    return;
  }

  const therapists = await getCachedTherapists();
  const ranked = rankTherapists(client, therapists);

  await saveMatches(matchRequestId, clientId, ranked);
  await updateMatchRequestStatus(matchRequestId, "completed");

  console.log(`[${CONSUMER_NAME}] matched ${clientId} -> ${ranked.length} eligible therapists`);
}

async function runWorkerLoop(): Promise<void> {
  await ensureConsumerGroup();
  console.log(`[${CONSUMER_NAME}] started, waiting for match requests...`);

  for (;;) {
    const result = (await redis.xreadgroup(
      "GROUP",
      GROUP_NAME,
      CONSUMER_NAME,
      "COUNT",
      10,
      "BLOCK",
      5000,
      "STREAMS",
      STREAM_KEY,
      ">"
    )) as unknown as StreamReadResult;

    if (!result) continue; // BLOCK timed out — loop again

    for (const [, entries] of result) {
      for (const [id, fields] of entries) {
        const { matchRequestId, clientId } = fieldsToObject(fields);
        try {
          if (!matchRequestId || !clientId) {
            throw new Error(`malformed stream entry ${id}: ${fields.join(",")}`);
          }
          await processMessage(matchRequestId, clientId);
        } catch (err) {
          console.error(`[${CONSUMER_NAME}] failed to process ${id}:`, err);
        } finally {
          // Ack even on failure for this demo; a production version would
          // leave failed messages unacked so XPENDING/XCLAIM can retry them
          // on another worker, with a max-attempts check against match_requests.attempts.
          await redis.xack(STREAM_KEY, GROUP_NAME, id);
        }
      }
    }
  }
}

runWorkerLoop().catch((err) => {
  console.error("worker crashed:", err);
  process.exit(1);
});