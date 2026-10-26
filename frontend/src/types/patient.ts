export type Sex = 'M' | 'F' | 'O' | 'U';

export interface Patient {
  id?: number;
  patient_id: string;
  name_ar?: string;
  name_en?: string;
  sex: Sex;
  date_of_birth?: string; // YYYY-MM-DD
  phone?: string;
  address?: string;
  referring_physician?: string;
  notes?: string;
  created_at?: number;
  updated_at?: number;
}

export interface PatientCandidate extends Patient {
  confidence: number;
  match_type: 'EXACT_MATCH' | 'PHONE_MATCH' | 'NAME_MATCH' | 'FUZZY_MATCH';
}

export interface MatchPatientsResponse {
  exact_match: boolean;
  match_count: number;
  candidates: PatientCandidate[];
}
