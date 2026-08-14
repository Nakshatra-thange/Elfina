import pg from "pg";
import { DATABASE_URL } from "./config.js";
import type { ClientPreferences, ScoredMatch, TherapistProfile } from "./types.js";

export const pool = new pg.Pool({ connectionString: DATABASE_URL });

// ---------- Reads ----------

export async function getClientPreferences(
  clientId: string
): Promise<ClientPreferences | null> {
  const { rows } = await pool.query(
    `select c.id as client_id, cp.concerns, cp.preferred_gender, cp.preferred_languages,
            cp.budget_min_inr, cp.budget_max_inr, cp.availability, cp.values_and_style, cp.deal_breakers
     from clients c
     join client_preferences cp on cp.client_id = c.id
     where c.id = $1`,
    [clientId]
  );
  const row = rows[0];
  if (!row) return null;

  return {
    clientId: row.client_id,
    concerns: row.concerns,
    preferredGender: row.preferred_gender ?? "no_preference",
    preferredLanguages: row.preferred_languages,
    budgetMinInr: row.budget_min_inr,
    budgetMaxInr: row.budget_max_inr,
    availability: row.availability,
    valuesAndStyle: row.values_and_style,
    dealBreakers: row.deal_breakers,
  };
}

export async function getActiveApprovedTherapists(): Promise<TherapistProfile[]> {
  const { rows } = await pool.query(
    `select t.id as therapist_id, t.screening_status, t.is_active,
            tp.specialties, tp.modalities, tp.gender, tp.languages,
            tp.session_rate_inr, tp.availability, tp.values_and_style
     from therapists t
     join therapist_profiles tp on tp.therapist_id = t.id
     where t.is_active = true and t.screening_status = 'approved'`
  );

  return rows.map((row) => ({
    therapistId: row.therapist_id,
    specialties: row.specialties,
    modalities: row.modalities,
    gender: row.gender,
    languages: row.languages,
    sessionRateInr: row.session_rate_inr,
    availability: row.availability,
    valuesAndStyle: row.values_and_style,
    isActive: row.is_active,
    screeningStatus: row.screening_status,
  }));
}

// ---------- Outbox: match_requests ----------

export async function createMatchRequest(clientId: string): Promise<string> {
  const { rows } = await pool.query(
    `insert into match_requests (client_id) values ($1) returning id`,
    [clientId]
  );
  return rows[0].id;
}

export async function updateMatchRequestStatus(
  matchRequestId: string,
  status: "processing" | "completed" | "failed"
): Promise<void> {
  await pool.query(
    `update match_requests
     set status = $2,
         attempts = attempts + case when $2 = 'processing' then 1 else 0 end,
         processed_at = case when $2 in ('completed', 'failed') then now() else processed_at end
     where id = $1`,
    [matchRequestId, status]
  );
}

// ---------- Writes: matches ----------

export async function saveMatches(
  matchRequestId: string,
  clientId: string,
  scoredMatches: ScoredMatch[]
): Promise<void> {
  if (scoredMatches.length === 0) return;

  const client = await pool.connect();
  try {
    await client.query("begin");
    for (let i = 0; i < scoredMatches.length; i++) {
      const m = scoredMatches[i]!;
      await client.query(
        `insert into matches (match_request_id, client_id, therapist_id, score, explanation, rank)
         values ($1, $2, $3, $4, $5, $6)`,
        [matchRequestId, clientId, m.therapistId, m.score, JSON.stringify(m.explanation), i + 1]
      );
    }
    await client.query("commit");
  } catch (err) {
    await client.query("rollback");
    throw err;
  } finally {
    client.release();
  }
}

export interface MatchRequestResult {
  id: string;
  status: string;
  attempts: number;
  createdAt: string;
  processedAt: string | null;
  matches: ScoredMatch[] | null;
}

export async function getMatchRequestResult(
  matchRequestId: string
): Promise<MatchRequestResult | null> {
  const { rows } = await pool.query(
    `select mr.id, mr.status, mr.attempts, mr.created_at, mr.processed_at,
            json_agg(
              json_build_object(
                'therapistId', m.therapist_id,
                'score', m.score,
                'rank', m.rank,
                'explanation', m.explanation
              ) order by m.rank
            ) filter (where m.id is not null) as matches
     from match_requests mr
     left join matches m on m.match_request_id = mr.id
     where mr.id = $1
     group by mr.id`,
    [matchRequestId]
  );
  const row = rows[0];
  if (!row) return null;

  return {
    id: row.id,
    status: row.status,
    attempts: row.attempts,
    createdAt: row.created_at,
    processedAt: row.processed_at,
    matches: row.matches,
  };
}