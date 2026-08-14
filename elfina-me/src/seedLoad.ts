import { pool } from "./db.js";

const SPECIALTIES = ["anxiety", "burnout", "trauma", "depression", "relationships", "addiction", "grief"];
const MODALITIES = ["CBT", "psychodynamic", "somatic", "ACT"];
const LANGUAGES = ["en", "hi", "mr", "ta"];
const GENDERS = ["male", "female", "non_binary"];
const STYLES: string[] = ["direct", "gentle", "exploratory"];
const PACES: string[] = ["structured", "flexible"];

function pick<T>(arr: T[]): T {
  return arr[Math.floor(Math.random() * arr.length)]!;
}
function pickMany<T>(arr: T[], n: number): T[] {
  return [...arr].sort(() => Math.random() - 0.5).slice(0, n);
}

async function seedLoad(): Promise<void> {
  console.log("Seeding 100 therapists...");
  for (let i = 0; i < 100; i++) {
    const t = await pool.query(
      `insert into therapists (full_name, email, screening_status, is_active) values ($1, $2, 'approved', true) returning id`,
      [`Load Therapist ${i}`, `load.therapist.${i}@example.com`]
    );
    await pool.query(
      `insert into therapist_profiles
         (therapist_id, specialties, modalities, gender, languages, session_rate_inr, availability, values_and_style)
       values ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [
        t.rows[0].id,
        pickMany(SPECIALTIES, 2 + Math.floor(Math.random() * 3)),
        pickMany(MODALITIES, 1 + Math.floor(Math.random() * 2)),
        pick(GENDERS),
        pickMany(LANGUAGES, 1 + Math.floor(Math.random() * 2)),
        1500 + Math.floor(Math.random() * 2000),
        JSON.stringify([{ day: "mon", startHour: 9 + Math.floor(Math.random() * 10), endHour: 20 }]),
        JSON.stringify({ communicationStyle: pick(STYLES), pace: pick(PACES), directiveness: Math.random() }),
      ]
    );
  }

  console.log("Seeding 20 clients...");
  const clientIds: string[] = [];
  for (let i = 0; i < 20; i++) {
    const c = await pool.query(
      `insert into clients (full_name, whatsapp_number, email) values ($1, $2, $3) returning id`,
      [`Load Client ${i}`, `+9198765${String(i).padStart(5, "0")}`, `load.client.${i}@example.com`]
    );
    await pool.query(
      `insert into client_preferences
         (client_id, concerns, preferred_gender, preferred_languages, budget_min_inr, budget_max_inr, availability, values_and_style, deal_breakers)
       values ($1, $2, 'no_preference', $3, 1000, 4000, $4, $5, '{}')`,
      [
        c.rows[0].id,
        pickMany(SPECIALTIES, 2),
        pickMany(LANGUAGES, 1),
        JSON.stringify([{ day: "mon", startHour: 18, endHour: 20 }]),
        JSON.stringify({ communicationStyle: pick(STYLES), pace: pick(PACES), directiveness: Math.random() }),
      ]
    );
    clientIds.push(c.rows[0].id);
  }

  const fs = await import("node:fs");
  fs.writeFileSync("client_ids.json", JSON.stringify(clientIds, null, 2));
  console.log("client_ids.json written with", clientIds.length, "ids");
  await pool.end();
}

seedLoad().catch((err) => {
  console.error(err);
  process.exit(1);
});