export type Day = "mon" | "tue" | "wed" | "thu" | "fri" | "sat" | "sun";

export interface AvailabilityWindow {
  day: Day;
  startHour: number; // 0-23, local time
  endHour: number; // 0-23, local time, must be > startHour
}

export interface ValuesAndStyle {
  communicationStyle: "direct" | "gentle" | "exploratory";
  pace: "structured" | "flexible";
  /** 0 = fully non-directive, 1 = highly directive */
  directiveness: number;
}

export interface ClientPreferences {
  clientId: string;
  concerns: string[]; // e.g. ["anxiety", "burnout"]
  preferredGender: "male" | "female" | "no_preference";
  preferredLanguages: string[];
  budgetMinInr: number | null;
  budgetMaxInr: number | null;
  availability: AvailabilityWindow[];
  valuesAndStyle: ValuesAndStyle;
  dealBreakers: string[]; // e.g. ["male_therapist"], hard exclusions
}

export interface TherapistProfile {
  therapistId: string;
  specialties: string[]; // e.g. ["anxiety", "trauma"]
  modalities: string[]; // e.g. ["CBT", "psychodynamic"]
  gender: "male" | "female" | "non_binary";
  languages: string[];
  sessionRateInr: number;
  availability: AvailabilityWindow[];
  valuesAndStyle: ValuesAndStyle;
  isActive: boolean;
  screeningStatus: "pending" | "in_review" | "approved" | "rejected";
}

export interface MatchExplanationFactor {
  factor: string;
  weight: number;
  /** weight * this factor's own 0-1 subscore */
  contribution: number;
  detail: string;
}

export interface ScoredMatch {
  therapistId: string;
  score: number; // 0-1
  explanation: MatchExplanationFactor[];
}