import { rankTherapists } from "./scoring.js";
import type { ClientPreferences, TherapistProfile } from "./types.js";

const client: ClientPreferences = {
  clientId: "client-1",
  concerns: ["anxiety", "burnout"],
  preferredGender: "no_preference",
  preferredLanguages: ["en"],
  budgetMinInr: 1000,
  budgetMaxInr: 3000,
  availability: [{ day: "mon", startHour: 18, endHour: 20 }],
  valuesAndStyle: { communicationStyle: "gentle", pace: "flexible", directiveness: 0.3 },
  dealBreakers: [],
};

const therapists: TherapistProfile[] = [
  {
    therapistId: "therapist-A-strong-fit",
    specialties: ["anxiety", "burnout", "trauma"],
    modalities: ["CBT"],
    gender: "female",
    languages: ["en", "hi"],
    sessionRateInr: 2200,
    availability: [{ day: "mon", startHour: 17, endHour: 21 }],
    valuesAndStyle: { communicationStyle: "gentle", pace: "flexible", directiveness: 0.35 },
    isActive: true,
    screeningStatus: "approved",
  },
  {
    therapistId: "therapist-B-weak-fit",
    specialties: ["addiction"],
    modalities: ["psychodynamic"],
    gender: "male",
    languages: ["en"],
    sessionRateInr: 2800,
    availability: [{ day: "wed", startHour: 9, endHour: 11 }],
    valuesAndStyle: { communicationStyle: "direct", pace: "structured", directiveness: 0.9 },
    isActive: true,
    screeningStatus: "approved",
  },
  {
    therapistId: "therapist-C-ineligible-not-screened",
    specialties: ["anxiety"],
    modalities: ["CBT"],
    gender: "female",
    languages: ["en"],
    sessionRateInr: 1500,
    availability: [{ day: "mon", startHour: 18, endHour: 20 }],
    valuesAndStyle: { communicationStyle: "gentle", pace: "flexible", directiveness: 0.3 },
    isActive: true,
    screeningStatus: "pending", // not yet approved -> must be filtered out
  },
  {
    therapistId: "therapist-D-over-budget",
    specialties: ["anxiety", "burnout"],
    modalities: ["CBT"],
    gender: "female",
    languages: ["en"],
    sessionRateInr: 5000, // exceeds client's budgetMaxInr -> must be filtered out
    availability: [{ day: "mon", startHour: 18, endHour: 20 }],
    valuesAndStyle: { communicationStyle: "gentle", pace: "flexible", directiveness: 0.3 },
    isActive: true,
    screeningStatus: "approved",
  },
];

const results = rankTherapists(client, therapists);

console.log(`Eligible + ranked matches: ${results.length} (of ${therapists.length} candidates)\n`);
for (const r of results) {
  console.log(`${r.therapistId}  ->  score ${r.score}`);
  for (const f of r.explanation) {
    console.log(`   ${f.factor.padEnd(20)} weight ${f.weight.toFixed(2)}  contribution ${f.contribution.toFixed(3)}  — ${f.detail}`);
  }
  console.log("");
}