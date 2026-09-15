export type ReportType = 'VISIT' | 'INVOICE' | 'DAILY_STATS' | 'UNKNOWN';
export type ReportStatus = 'DRAFT' | 'FINAL' | 'UNKNOWN';

export interface Report {
  id: number;
  type: ReportType;
  entity_id: string;
  template_id: string;
  status: ReportStatus;
  generated_by: string;
  generated_date: number; // Unix timestamp
  file_url?: string;
}

export interface ReportCreatePayload {
  type: ReportType;
  entity_id: string;
  template_id: string;
  file_url?: string;
}
