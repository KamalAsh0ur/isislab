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
 result_version?: number;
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
 // Reference Snapshot Fields
 reference_interval_id?: number;
 reference_interval_version?: number;
 resolved_reference_label?: string;
 resolved_at?: number;
 resolved_reference_min?: number;
 resolved_reference_max?: number;
 resolved_reference_text?: string;
 resolved_reference_unit?: string;
}

export type ResultFlag =
 |'NORMAL'
 |'LOW'
 |'HIGH'
 |'CRITICAL'
 |'UNDEFINED';

export type ResultStatus =
 |'PENDING'
 |'ENTERED'
 |'REVIEWED'
 |'VALIDATED'
 |'RELEASED'
 |'REJECTED'
 |'REPEATED';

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

export interface Antibiogram {
 id?: number;
 organism_id?: number;
 antibiotic_name: string;
 mic: string;
 susceptibility:'S'|'I'|'R';
}

export interface Organism {
 id?: number;
 culture_id?: number;
 organism_name: string;
 colony_count: string;
 antibiograms: Antibiogram[];
}

export interface CultureResult {
 id?: number;
 order_item_id: number;
 specimen_id: number;
 status: string;
 comment: string;
 organisms: Organism[];
}
