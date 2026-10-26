export interface ReferenceRange {
  id?: number;
  test_id?: number;
  sex: 'M' | 'F' | 'U';
  min_age_days: number;
  max_age_days: number;
  low_normal: number;
  high_normal: number;
  low_critical: number;
  high_critical: number;
}

export interface TestDefinition {
  id?: number;
  test_code: string;
  name_ar: string;
  name_en: string;
  unit: string;
  department: string;
  turnaround_time_mins: number;
  is_active: boolean;
  result_type?: 'NUMERIC' | 'TEXT' | 'QUALITATIVE' | 'CULTURE' | 'CALCULATED';
  specimen_type?: string;
  container?: string;
  method?: string;
  decimal_precision?: number;
  formula?: string;
  report_template?: string;
  reference_ranges?: ReferenceRange[];
  price?: number;
}

export interface TestProfile {
  id?: number;
  profile_code: string;
  name_ar: string;
  name_en: string;
  is_active: boolean;
  price?: number;
  tests?: TestDefinition[];
}
