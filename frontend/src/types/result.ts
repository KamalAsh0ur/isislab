export interface TestResult {
  id: number;
  result_id: string;
  order_id: string;
  test_definition_id: number;
  test_parameter?: string;
  value: string;
  unit: string;
  reference_range: string;
  reference_low: number;
  reference_high: number;
  flag: ResultFlag;
  status: ResultStatus;
  measured_date: number;
  measured_by: string;
  comment: string;
  // Review/Validation/Release tracking (ISO 15189)
  reviewed_date: number;
  reviewed_by: string;
  validated_date: number;
  validated_by: string;
  released_date: number;
  released_by: string;
}

export type ResultFlag =
  | 'NORMAL'
  | 'LOW'
  | 'HIGH'
  | 'CRITICAL'
  | 'UNDEFINED';

export type ResultStatus =
  | 'PENDING'
  | 'ENTERED'
  | 'REVIEWED'
  | 'VALIDATED'
  | 'RELEASED'
  | 'REJECTED'
  | 'REPEATED';

export interface ResultFilter {
  status?: string;
  order_id?: string;
  flag?: string;
  limit?: number;
  offset?: number;
}

export interface ResultListResponse {
  results: TestResult[];
  total: number;
  limit: number;
  offset: number;
}
