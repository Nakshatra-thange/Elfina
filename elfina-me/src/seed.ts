import { pool } from "./db.js";

async function seed(): Promise<void> {
  const clientRes = await pool.query(
    `insert into clients (full_name, whatsapp_number, email) values ($1, $2, $3)
     on conflict (whatsapp_number) do update set full_name = excluded.full_name, email = excluded.email
     returning id`,
    ["Seed Client", "+919876500001", "seed.client@example.com"]
  );
  const clientId: string = clientRes.rows[0].id;

  await pool.query(
    `insert into client_preferences
       (client_id, concerns, preferred_gender, preferred_languages, budget_min_inr, budget_max_inr, availability, values_and_style, deal_breakers)
     values ($1, $2, $3, $4, $5, $6, $7, $8, $9)
     on conflict (client_id) do update set
       concerns = excluded.concerns,
       preferred_gender = excluded.preferred_gender,
       preferred_languages = excluded.preferred_languages,
       budget_min_inr = excluded.budget_min_inr,
       budget_max_inr = excluded.budget_max_inr,
       availability = excluded.availability,
       values_and_style = excluded.values_and_style,
       deal_breakers = excluded.deal_breakers`,
    [
      clientId,
      ["anxiety", "burnout"],
      "no_preference",
      ["en"],
      1000,
      3000,
      JSON.stringify([{ day: "mon", startHour: 18, endHour: 20 }]),
      JSON.stringify({ communicationStyle: "gentle", pace: "flexible", directiveness: 0.3 }),
      [],
    ]
  );

  const therapistSeeds = [
    {
      name: "Strong Fit Therapist",
      email: "strong.fit@example.com",
      specialties: ["anxiety", "burnout", "trauma"],
      modalities: ["CBT"],
      gender: "female",
      languages: ["en", "hi"],
      rate: 2200,
      availability: [{ day: "mon", startHour: 17, endHour: 21 }],
      valuesAndStyle: { communicationStyle: "gentle", pace: "flexible", directiveness: 0.35 },
    },
    {
      name: "Weak Fit Therapist",
      email: "weak.fit@example.com",
      specialties: ["addiction"],
      modalities: ["psychodynamic"],
      gender: "male",
      languages: ["en"],
      rate: 2800,
      availability: [{ day: "wed", startHour: 9, endHour: 11 }],
      valuesAndStyle: { communicationStyle: "direct", pace: "structured", directiveness: 0.9 },
    },
  ];

  for (const t of therapistSeeds) {
    const therapistRes = await pool.query(
      `insert into therapists (full_name, email, screening_status, is_active)
       values ($1, $2, 'approved', true)
       on conflict (email) do update set full_name = excluded.full_name, screening_status = 'approved', is_active = true
       returning id`,
      [t.name, t.email]
    );
    const therapistId: string = therapistRes.rows[0].id;

    await pool.query(
      `insert into therapist_profiles
         (therapist_id, specialties, modalities, gender, languages, session_rate_inr, availability, values_and_style)
       values ($1, $2, $3, $4, $5, $6, $7, $8)
       on conflict (therapist_id) do update set
         specialties = excluded.specialties,
         modalities = excluded.modalities,
         gender = excluded.gender,
         languages = excluded.languages,
         session_rate_inr = excluded.session_rate_inr,
         availability = excluded.availability,
         values_and_style = excluded.values_and_style`,
      [
        therapistId,
        t.specialties,
        t.modalities,
        t.gender,
        t.languages,
        t.rate,
        JSON.stringify(t.availability),
        JSON.stringify(t.valuesAndStyle),
      ]
    );
  }

  console.log("Seeded client:", clientId);
  await pool.end();
}

seed().catch((err) => {
  console.error(err);
  process.exit(1);
});