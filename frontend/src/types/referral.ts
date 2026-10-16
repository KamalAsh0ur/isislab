export type ReferralStatus =
  | 'PENDING_DISPATCH'
  | 'DISPATCHED'
  | 'RECEIVED_BY_LAB'
  | 'IN_ANALYSIS'
  | 'RESULTS_RECEIVED'
  | 'VERIFIED'
  | 'CANCELLED';

export type TransportCondition = 'Ambient' | 'Refrigerated' | 'Frozen' | 'Dry Ice';

export interface ReferralLab {
  id: number;
  code: string;
  name: string;
  contact_person: string;
  phone: string;
  email: string;
  address: string;
  accreditation_number: string;
  is_active: boolean;
  created_at?: number;
  updated_at?: number;
}

export interface SampleReferral {
  id: number;
  sample_id: string;
  referral_lab_id: number;
  referral_lab_name?: string;
  referral_lab_accreditation?: string;
  test_names: string;
  status: ReferralStatus;
  transport_condition: TransportCondition;
  courier_name?: string;
  tracking_number?: string;
  dispatched_at?: number;
  expected_results_at?: number;
  results_received_at?: number;
  external_reference_id?: string;
  results_data?: string;
  clinical_notes?: string;
  created_by?: string;
  created_at?: number;
  updated_at?: number;
  patient_name?: string;
  patient_id?: string;
}

export interface CreateReferralLabPayload {
  code: string;
  name: string;
  contact_person?: string;
  phone?: string;
  email?: string;
  address?: string;
  accreditation_number?: string;
  is_active?: boolean;
}

export interface CreateSampleReferralPayload {
  sample_id: string;
  referral_lab_id: number;
  test_names: string;
  transport_condition?: TransportCondition;
  courier_name?: string;
  tracking_number?: string;
  expected_results_at?: number;
  clinical_notes?: string;
}

export interface UpdateSampleReferralStatusPayload {
  status: ReferralStatus;
  notes?: string;
  external_reference_id?: string;
  results_data?: string;
}

export interface SampleReferralFilter {
  sample_id?: string;
  referral_lab_id?: number;
  status?: string;
}
