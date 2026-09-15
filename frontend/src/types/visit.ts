export interface Visit {
  id?: number;
  visit_id: string;
  patient_id: number;
  visit_date: number; // Unix timestamp
  physician?: string;
  notes?: string;
  created_at?: number;
  updated_at?: number;
}
