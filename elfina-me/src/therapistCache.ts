import { redis } from "./stream.js";
import { getActiveApprovedTherapists } from "./db.js";
import type { TherapistProfile } from "./types.js";

const CACHE_KEY = "therapists:active";
const CACHE_TTL_SECONDS = 300;

export async function warmTherapistCache(): Promise<number> {
  const therapists = await getActiveApprovedTherapists();
  await redis.set(CACHE_KEY, JSON.stringify(therapists), "EX", CACHE_TTL_SECONDS);
  return therapists.length;
}

export async function getCachedTherapists(): Promise<TherapistProfile[]> {
  const cached = await redis.get(CACHE_KEY);
  if (cached) {
    return JSON.parse(cached) as TherapistProfile[];
  }
  // Cache miss (cold start or TTL expiry) — fall back to Postgres and repopulate.
  const therapists = await getActiveApprovedTherapists();
  await redis.set(CACHE_KEY, JSON.stringify(therapists), "EX", CACHE_TTL_SECONDS);
  return therapists;
}