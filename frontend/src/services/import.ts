import api from './api';

export interface ImportSummary {
  imported: {
    samples: number;
    orders: number;
    results: number;
  };
}

export async function importHl7(content: string): Promise<ImportSummary> {
  const response = await api.post<ImportSummary>('/hl7/import', content, {
    headers: { 'Content-Type': 'text/plain' },
    timeout: 120000, // 2 minutes
  });
  return response.data;
}

export async function importFhir(content: string): Promise<ImportSummary> {
  const response = await api.post<ImportSummary>('/fhir/import', content, {
    headers: { 'Content-Type': 'application/fhir+json' },
    timeout: 120000, // 2 minutes
  });
  return response.data;
}

export interface LegacyInspectionData {
  is_multi_file?: boolean;
  file_count?: number;
  files?: Array<{
    file_name: string;
    file_path: string;
    file_size_mb: number;
    patients_count: number;
    test_results_count: number;
    date_range: { min: string | null; max: string | null };
  }>;
  file_name: string;
  file_size_bytes: number;
  file_size_mb: number;
  total_tables: number;
  system_type: string;
  lab_name: string;
  date_range: {
    min: string | null;
    max: string | null;
  };
  patients_count: number;
  cross_file_duplicates_detected?: number;
  smart_dedup_supported?: boolean;
  test_results_count: number;
  test_catalog_count: number;
  profiles_count: number;
  referring_doctors_count: number;
  panels: Record<string, number>;
}

export interface LegacyMigrationData {
  files_processed?: number;
  test_definitions_created: number;
  test_definitions_reused?: number;
  test_profiles_created: number;
  patients_created: number;
  patients_updated: number;
  patients_merged?: number;
  visits_created: number;
  visits_deduplicated?: number;
  samples_created: number;
  samples_deduplicated?: number;
  orders_created: number;
  orders_deduplicated?: number;
  results_created: number;
  results_deduplicated?: number;
  invoices_created: number;
  invoices_deduplicated?: number;
  payments_created: number;
  errors: string[];
}

export interface LegacyMigrationOptions {
  file_path?: string;
  file_paths?: string[];
  limit?: number;
  date_from?: string;
  date_to?: string;
  dry_run?: boolean;
  smart_dedup?: boolean;
  merge_by_phone?: boolean;
  merge_by_name_dob?: boolean;
  visit_window_hours?: number;
  enrich_missing_patient_data?: boolean;
  reuse_existing_catalog?: boolean;
}

export async function inspectLegacyBackup(filePaths: string | string[]): Promise<LegacyInspectionData> {
  const payload = Array.isArray(filePaths)
    ? { file_paths: filePaths }
    : { file_path: filePaths };
  const response = await api.post<{ data: LegacyInspectionData }>('/backup/legacy/inspect', payload, {
    timeout: 300000, // 5 minutes for deep inspection of multiple large MDB databases
  });
  return response.data.data;
}

export async function restoreLegacyBackup(options: LegacyMigrationOptions): Promise<LegacyMigrationData> {
  const response = await api.post<{ data: LegacyMigrationData }>('/backup/legacy/restore', options, {
    timeout: 1800000, // 30 minutes for multi-database MDB migration with deduplication
  });
  return response.data.data;
}
