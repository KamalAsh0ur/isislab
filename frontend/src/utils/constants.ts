import { t } from'../i18n';

// --- Status display labels (use t() for localized display) ---
// These functions return the localized label for a given status key.

export function getSampleStatusLabel(status: string): string {
 const map: Record<string, string> = {
 REGISTERED:'status.registered',
 COLLECTED:'status.collected',
 RECEIVED:'status.received',
 PROCESSING:'status.processing',
 IN_ANALYSIS:'status.inAnalysis',
 ANALYZED:'status.analyzed',
 RESULT_ENTERED:'status.resultEntered',
 REVIEWED:'status.reviewed',
 VALIDATED:'status.validated',
 RELEASED:'status.released',
 REJECTED:'status.rejected',
 ARCHIVED:'status.archived',
 };
 return t(map[status] || status);
}

export function getOrderStatusLabel(status: string): string {
 const map: Record<string, string> = {
 REQUESTED:'status.requested',
 IN_PROGRESS:'status.inProgress',
 COMPLETED:'status.completed',
 VALIDATED:'status.validated',
 CANCELLED:'status.cancelled',
 };
 return t(map[status] || status);
}

export function getResultStatusLabel(status: string): string {
 const map: Record<string, string> = {
 PENDING:'status.pending',
 ENTERED:'status.entered',
 VALIDATED:'status.validated',
 REJECTED:'status.rejected',
 REPEATED:'status.repeated',
 };
 return t(map[status] || status);
}

export function getResultFlagLabel(flag: string): string {
 const map: Record<string, string> = {
 NORMAL:'flags.normal',
 LOW:'flags.low',
 HIGH:'flags.high',
 CRITICAL:'flags.critical',
 UNDEFINED:'flags.undefined',
 };
 return t(map[flag] || flag);
}

export function getOrderPriorityLabel(priority: string): string {
 const map: Record<string, string> = {
 NORMAL:'priority.normal',
 URGENT:'priority.urgent',
 EMERGENCY:'priority.emergency',
 };
 return t(map[priority] || priority);
}

// --- Backwards compatibility: legacy constants that pages still reference ---
// These map status keys → English labels. New code should use the functions above.
export const SAMPLE_STATUSES = {
 ORDERED:'Ordered',
 COLLECTED:'Collected',
 IN_TRANSIT:'In Transit',
 RECEIVED:'Received',
 REGISTERED:'Registered',
 PROCESSING:'Processing',
 IN_ANALYSIS:'In Analysis',
 ANALYZED:'Analyzed',
 VALIDATED:'Validated',
 RELEASED:'Released',
 ARCHIVED:'Archived',
} as const;

export const STATUS_COLORS = {
 ORDERED:'bg-slate-50 text-slate-700 border-slate-200',
 COLLECTED:'bg-teal-50 text-teal-700 border-teal-200',
 IN_TRANSIT:'bg-indigo-50 text-indigo-700 border-indigo-200',
 RECEIVED:'bg-sky-50 text-sky-700 border-sky-200',
 REGISTERED:'bg-sky-50 text-sky-700 border-sky-200',
 PROCESSING:'bg-amber-50 text-amber-700 border-amber-200',
 IN_ANALYSIS:'bg-amber-50 text-amber-700 border-amber-200',
 ANALYZED:'bg-purple-50 text-purple-700 border-purple-200',
 VALIDATED:'bg-emerald-50 text-emerald-700 border-emerald-200',
 RELEASED:'bg-emerald-50 text-emerald-700 border-emerald-200',
 ARCHIVED:'bg-slate-50 text-slate-700 border-slate-200',
} as const;

export const ORDER_STATUSES = {
 REQUESTED:'Requested',
 IN_PROGRESS:'In Progress',
 COMPLETED:'Completed',
 VALIDATED:'Validated',
 CANCELLED:'Cancelled',
} as const;

export const ORDER_STATUS_COLORS = {
 REQUESTED:'bg-blue-100 text-blue-800',
 IN_PROGRESS:'bg-yellow-100 text-yellow-800',
 COMPLETED:'bg-purple-100 text-purple-800',
 VALIDATED:'bg-green-100 text-green-800',
 CANCELLED:'bg-red-100 text-red-800',
} as const;

export const ORDER_PRIORITIES = {
 NORMAL:'Normal',
 URGENT:'Urgent',
 EMERGENCY:'Emergency',
} as const;

export const ORDER_PRIORITY_COLORS = {
 NORMAL:'bg-gray-100 text-gray-800',
 URGENT:'bg-orange-100 text-orange-800',
 EMERGENCY:'bg-red-100 text-red-800',
} as const;

export const RESULT_STATUSES = {
 PENDING:'Pending',
 ENTERED:'Entered',
 REVIEWED:'Reviewed',
 VALIDATED:'Validated',
 RELEASED:'Released',
 REJECTED:'Rejected',
 REPEATED:'Repeated',
} as const;

export const RESULT_STATUS_COLORS = {
 PENDING:'bg-gray-100 text-gray-800',
 ENTERED:'bg-blue-100 text-blue-800',
 REVIEWED:'bg-indigo-100 text-indigo-800',
 VALIDATED:'bg-green-100 text-green-800',
 RELEASED:'bg-emerald-100 text-emerald-800',
 REJECTED:'bg-red-100 text-red-800',
 REPEATED:'bg-yellow-100 text-yellow-800',
} as const;

export const RESULT_FLAGS = {
 NORMAL:'Normal',
 LOW:'Low',
 HIGH:'High',
 CRITICAL:'Critical',
 UNDEFINED:'Undefined',
} as const;

export const RESULT_FLAG_COLORS = {
 NORMAL:'bg-green-100 text-green-800',
 LOW:'bg-blue-100 text-blue-800',
 HIGH:'bg-orange-100 text-orange-800',
 CRITICAL:'bg-red-100 text-red-800',
 UNDEFINED:'bg-gray-100 text-gray-600',
} as const;

// API Configuration
export const API_BASE_URL = import.meta.env.VITE_API_URL ||'http://localhost:8080/api/v1';

// Authentication storage keys (Rule 4: check isislab_* with legacy opensylab_* fallback)
export const API_KEY_STORAGE_KEY = 'isislab_api_key';
export const LEGACY_API_KEY_STORAGE_KEY = 'opensylab_api_key';

export const JWT_TOKEN_STORAGE_KEY = 'isislab_jwt_token';
export const LEGACY_JWT_TOKEN_STORAGE_KEY = 'opensylab_jwt_token';

export const USER_INFO_STORAGE_KEY = 'isislab_user_info';
export const LEGACY_USER_INFO_STORAGE_KEY = 'opensylab_user_info';

export const TOKEN_EXPIRY_STORAGE_KEY = 'isislab_token_expiry';
export const LEGACY_TOKEN_EXPIRY_STORAGE_KEY = 'opensylab_token_expiry';

export const SAMPLE_TRANSITIONS: Record<string, string[]> = {
 ORDERED: ['COLLECTED','CANCELLED'],
 COLLECTED: ['IN_TRANSIT','RECEIVED','REGISTERED'],
 IN_TRANSIT: ['RECEIVED','REGISTERED'],
 RECEIVED: ['REGISTERED'],
 REGISTERED: ['PROCESSING','IN_ANALYSIS','ARCHIVED'],
 PROCESSING: ['IN_ANALYSIS','ARCHIVED'],
 IN_ANALYSIS: ['ANALYZED','ARCHIVED'],
 ANALYZED: ['VALIDATED','ARCHIVED'],
 VALIDATED: ['RELEASED','ARCHIVED'],
 RELEASED: ['ARCHIVED'],
 ARCHIVED: [],
 CANCELLED: [],
};

export const ORDER_TRANSITIONS: Record<string, string[]> = {
 REQUESTED: ['IN_PROGRESS','CANCELLED'],
 IN_PROGRESS: ['COMPLETED','CANCELLED'],
 COMPLETED: ['VALIDATED'],
 VALIDATED: [],
 CANCELLED: [],
};

export const RESULT_TRANSITIONS: Record<string, string[]> = {
 PENDING: ['ENTERED','REJECTED'],
 ENTERED: ['VALIDATED','REJECTED','REPEATED'],
 REPEATED: ['ENTERED','VALIDATED','REJECTED'],
 VALIDATED: [],
 REJECTED: [],
};
