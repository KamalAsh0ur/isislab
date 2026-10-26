import api from'./api';
import type { Sample, SampleFilter, SampleListResponse } from'../types/sample';

interface BackendSample {
 id: number;
 sample_id: string;
 patient_id: string;
 patient_name?: string;
 description?: string;
 status: string;
 registration_date: number;
 updated_at?: number;
}

const mapStatus = (backendStatus: string): Sample['status'] => {
 const statusMap: Record<string, Sample['status']> = {
'ORDERED':'ORDERED',
'COLLECTED':'COLLECTED',
'IN_TRANSIT':'IN_TRANSIT',
'RECEIVED':'RECEIVED',
'Erfasst':'REGISTERED','REGISTERED':'REGISTERED',
'PROCESSING':'PROCESSING',
'In Analyse':'IN_ANALYSIS','IN_ANALYSIS':'IN_ANALYSIS',
'Analysiert':'ANALYZED','ANALYZED':'ANALYZED',
'Validiert':'VALIDATED','VALIDATED':'VALIDATED',
'RELEASED':'RELEASED',
'Archiviert':'ARCHIVED','ARCHIVED':'ARCHIVED',
 };
 return statusMap[backendStatus] ||'REGISTERED';
};

// Safely parse timestamp from epoch seconds, milliseconds, or ISO strings
const parseSampleTimestamp = (val: unknown): string => {
  if (!val) return new Date().toISOString();
  if (typeof val === 'number') {
    const ms = val > 1e11 ? val : val * 1000;
    const d = new Date(ms);
    return isNaN(d.getTime()) ? new Date().toISOString() : d.toISOString();
  }
  if (typeof val === 'string') {
    const num = Number(val);
    if (!isNaN(num) && num > 0) {
      const ms = num > 1e11 ? num : num * 1000;
      const d = new Date(ms);
      if (!isNaN(d.getTime())) return d.toISOString();
    }
    const d = new Date(val);
    return isNaN(d.getTime()) ? new Date().toISOString() : d.toISOString();
  }
  return new Date().toISOString();
};

// Transform backend sample to frontend sample
const transformSample = (backendSample: BackendSample): Sample => {
  const rawSample = backendSample as unknown as Record<string, unknown>;
  const rawReg = backendSample.registration_date ?? rawSample.created_at ?? rawSample.collection_date;
  const rawUpd = backendSample.updated_at ?? rawSample.updated_at ?? rawReg;

  return {
    id: backendSample.id,
    sample_id: backendSample.sample_id || '',
    patient_id: String(backendSample.patient_id ?? ''),
    patient_name: backendSample.patient_name || '',
    description: backendSample.description || (typeof rawSample.notes === 'string' ? rawSample.notes : ''),
    status: mapStatus(backendSample.status),
    created_at: parseSampleTimestamp(rawReg),
    updated_at: parseSampleTimestamp(rawUpd),
  };
};

export const getSamples = async (filters?: SampleFilter): Promise<SampleListResponse> => {
 const response = await api.get<{ data: BackendSample[]; total: number }>('/samples', {
 params: filters,
 });

 // Transform backend response to frontend format
 const samples = response.data.data.map(transformSample);

 return {
 samples,
 total: response.data.total ?? samples.length,
 limit: filters?.limit || samples.length,
 offset: filters?.offset || 0,
 };
};

export const getSampleById = async (id: string): Promise<Sample> => {
 const response = await api.get<{ data: BackendSample }>(`/samples/${id}`);
 return transformSample(response.data.data);
};

export const createSample = async (sample: Omit<Sample,'id'|'created_at'|'updated_at'>): Promise<Sample> => {
 const response = await api.post<{ data: BackendSample }>('/samples', sample);
 return transformSample(response.data.data);
};

export const updateSample = async (id: string, sample: Partial<Sample>): Promise<Sample> => {
 const response = await api.put<{ data: BackendSample }>(`/samples/${id}`, sample);
 return transformSample(response.data.data);
};

export const deleteSample = async (id: string): Promise<void> => {
 await api.delete(`/samples/${id}`);
};

export const generateBarcode = async (): Promise<string> => {
 const response = await api.get<{ data: { barcode: string } }>('/samples/generate-barcode');
 return response.data.data.barcode;
};
