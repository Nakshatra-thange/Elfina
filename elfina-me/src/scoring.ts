import type {
    AvailabilityWindow,
    ClientPreferences,
    MatchExplanationFactor,
    ScoredMatch,
    TherapistProfile,
  } from "./types.js";
  
  // ------------------------------------------------------------------
  // Rule weights. Each rule below contributes weight * (its own 0-1
  // subscore) to the final score. Weights must sum to 1.0 — enforced
  // at module load so a typo here fails loudly instead of silently
  // producing a wrong "match quality" number.
  //
  // This is deliberately a small, fully-implemented set of *grouped*
  // rules rather than 40 flat if-statements. Each rule already reads a
  // multi-valued field (e.g. specialties, availability slots), so the
  // real variable count scales with questionnaire length without
  // touching this file — see the "extending" note at the bottom.
  // ------------------------------------------------------------------
  
  const WEIGHTS = {
    specialtyOverlap: 0.25,
    availabilityOverlap: 0.2,
    languageOverlap: 0.15,
    budgetFit: 0.1,
    genderPreference: 0.1,
    communicationStyle: 0.1,
    pace: 0.1,
  } as const;
  
  const WEIGHT_SUM = Object.values(WEIGHTS).reduce((a, b) => a + b, 0);
  if (Math.abs(WEIGHT_SUM - 1) > 1e-9) {
    throw new Error(`Scoring weights must sum to 1.0, got ${WEIGHT_SUM}`);
  }
  
  // ---------- Hard filters (run before any scoring) ----------
  
  export function isEligible(
    client: ClientPreferences,
    therapist: TherapistProfile
  ): boolean {
    if (!therapist.isActive) return false;
    if (therapist.screeningStatus !== "approved") return false;
  
    const hasSharedLanguage = client.preferredLanguages.some((l) =>
      therapist.languages.includes(l)
    );
    if (client.preferredLanguages.length > 0 && !hasSharedLanguage) return false;
  
    if (client.dealBreakers.includes("male_therapist") && therapist.gender === "male")
      return false;
    if (client.dealBreakers.includes("female_therapist") && therapist.gender === "female")
      return false;
  
    if (client.budgetMaxInr != null && therapist.sessionRateInr > client.budgetMaxInr) {
      return false;
    }
  
    return true;
  }
  
  // ---------- Individual rule scorers (each returns 0-1) ----------
  
  function jaccard(a: string[], b: string[]): number {
    if (a.length === 0 || b.length === 0) return 0;
    const setA = new Set(a);
    const setB = new Set(b);
    const intersection = [...setA].filter((x) => setB.has(x)).length;
    const union = new Set([...setA, ...setB]).size;
    return union === 0 ? 0 : intersection / union;
  }
  
  function scoreSpecialtyOverlap(
    client: ClientPreferences,
    therapist: TherapistProfile
  ): { score: number; detail: string } {
    const score = jaccard(client.concerns, therapist.specialties);
    const shared = client.concerns.filter((c) => therapist.specialties.includes(c));
    return {
      score,
      detail:
        shared.length > 0
          ? `Shares ${shared.length}/${client.concerns.length} of the client's stated concerns`
          : "No overlap between client concerns and therapist specialties",
    };
  }
  
  function windowsOverlap(a: AvailabilityWindow, b: AvailabilityWindow): boolean {
    return a.day === b.day && a.startHour < b.endHour && b.startHour < a.endHour;
  }
  
  function scoreAvailabilityOverlap(
    client: ClientPreferences,
    therapist: TherapistProfile
  ): { score: number; detail: string } {
    if (client.availability.length === 0) {
      return { score: 1, detail: "Client did not specify availability constraints" };
    }
    const matchingSlots = client.availability.filter((clientSlot) =>
      therapist.availability.some((tSlot) => windowsOverlap(clientSlot, tSlot))
    ).length;
    const score = matchingSlots / client.availability.length;
    return {
      score,
      detail: `${matchingSlots}/${client.availability.length} requested time slots overlap therapist availability`,
    };
  }
  
  function scoreLanguageOverlap(
    client: ClientPreferences,
    therapist: TherapistProfile
  ): { score: number; detail: string } {
    if (client.preferredLanguages.length === 0) {
      return { score: 1, detail: "No language preference specified" };
    }
    const score = jaccard(client.preferredLanguages, therapist.languages);
    return { score, detail: `Language overlap score: ${score.toFixed(2)}` };
  }
  
  function scoreBudgetFit(
    client: ClientPreferences,
    therapist: TherapistProfile
  ): { score: number; detail: string } {
    if (client.budgetMinInr == null && client.budgetMaxInr == null) {
      return { score: 1, detail: "No budget constraint specified" };
    }
    const min = client.budgetMinInr ?? 0;
    const max = client.budgetMaxInr ?? Infinity;
    if (therapist.sessionRateInr < min) {
      // Below the stated minimum isn't a problem for the client, but it's
      // worth a slightly lower score as it may signal a mismatch in experience.
      return { score: 0.85, detail: "Therapist rate is below the client's stated budget range" };
    }
    if (therapist.sessionRateInr <= max) {
      return { score: 1, detail: "Therapist rate fits within the client's budget range" };
    }
    return { score: 0, detail: "Therapist rate exceeds client's budget maximum" };
  }
  
  function scoreGenderPreference(
    client: ClientPreferences,
    therapist: TherapistProfile
  ): { score: number; detail: string } {
    if (client.preferredGender === "no_preference") {
      return { score: 1, detail: "No gender preference specified" };
    }
    const match = client.preferredGender === therapist.gender;
    return {
      score: match ? 1 : 0,
      detail: match ? "Matches client's stated gender preference" : "Does not match client's stated gender preference",
    };
  }
  
  function scoreCommunicationStyle(
    client: ClientPreferences,
    therapist: TherapistProfile
  ): { score: number; detail: string } {
    const match = client.valuesAndStyle.communicationStyle === therapist.valuesAndStyle.communicationStyle;
    const directivenessDelta = Math.abs(
      client.valuesAndStyle.directiveness - therapist.valuesAndStyle.directiveness
    );
    const score = (match ? 0.6 : 0) + 0.4 * (1 - directivenessDelta);
    return {
      score: Math.max(0, Math.min(1, score)),
      detail: match
        ? "Communication style matches; directiveness is closely aligned"
        : "Communication style differs from client's stated preference",
    };
  }
  
  function scorePace(
    client: ClientPreferences,
    therapist: TherapistProfile
  ): { score: number; detail: string } {
    const match = client.valuesAndStyle.pace === therapist.valuesAndStyle.pace;
    return {
      score: match ? 1 : 0.3,
      detail: match ? "Preferred session pace matches" : "Session pace differs from client's stated preference",
    };
  }
  
  // ---------- Orchestration ----------
  
  export function scoreMatch(
    client: ClientPreferences,
    therapist: TherapistProfile
  ): ScoredMatch {
    const rules: Array<{
      key: keyof typeof WEIGHTS;
      result: { score: number; detail: string };
    }> = [
      { key: "specialtyOverlap", result: scoreSpecialtyOverlap(client, therapist) },
      { key: "availabilityOverlap", result: scoreAvailabilityOverlap(client, therapist) },
      { key: "languageOverlap", result: scoreLanguageOverlap(client, therapist) },
      { key: "budgetFit", result: scoreBudgetFit(client, therapist) },
      { key: "genderPreference", result: scoreGenderPreference(client, therapist) },
      { key: "communicationStyle", result: scoreCommunicationStyle(client, therapist) },
      { key: "pace", result: scorePace(client, therapist) },
    ];
  
    const explanation: MatchExplanationFactor[] = rules.map(({ key, result }) => ({
      factor: key,
      weight: WEIGHTS[key],
      contribution: WEIGHTS[key] * result.score,
      detail: result.detail,
    }));
  
    const score = explanation.reduce((sum, factor) => sum + factor.contribution, 0);
  
    return {
      therapistId: therapist.therapistId,
      score: Math.round(score * 10000) / 10000,
      explanation: explanation.sort((a, b) => b.contribution - a.contribution),
    };
  }
  
  export function rankTherapists(
    client: ClientPreferences,
    therapists: TherapistProfile[]
  ): ScoredMatch[] {
    return therapists
      .filter((t) => isEligible(client, t))
      .map((t) => scoreMatch(client, t))
      .sort((a, b) => b.score - a.score);
  }
  
  // ---------- Extending to 40+ variables ----------
  // Add a new rule the same way as the ones above: a pure (client, therapist)
  // => { score, detail } function, one new entry in WEIGHTS, one new line in
  // the `rules` array. Because concerns/specialties/languages/availability
  // are each themselves multi-valued fields, the questionnaire can grow to
  // 40+ distinct data points feeding into this same 7-rule structure — the
  // rule count and the variable count are intentionally decoupled.