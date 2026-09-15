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
