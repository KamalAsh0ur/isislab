import api from './api';

export interface QcLot {
  id: number;
  lot_number: string;
  test_id: number;
  analyte_name: string;
  control_level: string; // 'Normal', 'Abnormal', 'Level 1', 'Level 2', etc.
  target_mean: number;
  standard_deviation: number;
  unit: string;
  expiration_date: string;
  manufacturer: string;
  active: boolean;
  created_at?: string;
}

export interface QcRun {
  id: number;
  lot_id: number;
  value: number;
  z_score: number;
  run_time: string;
  operator_name: string;
  status: 'ACCEPTED' | 'WARNING' | 'REJECTED';
  rules_violated: string[];
  corrective_action?: string;
  resolved_by?: string;
  resolved_at?: string;
}

export interface CreateQcLotInput {
  lot_number: string;
  test_id?: number;
  analyte_name: string;
  control_level: string;
  target_mean: number;
  standard_deviation: number;
  unit: string;
  expiration_date: string;
  manufacturer?: string;
  active?: boolean;
}

export interface RecordQcRunInput {
  lot_id: number;
  value: number;
  operator_name?: string;
}

export const qcService = {
  async getLots(activeOnly = true): Promise<QcLot[]> {
    const res = await api.get('/qc/lots', { params: { active: activeOnly } });
    const raw = res.data?.data || res.data?.lots || [];
    return raw.map((item: any) => ({
      id: item.id,
      lot_number: item.lot_number,
      test_id: item.test_id || 0,
      analyte_name: item.analyte_name || item.control_name || item.test_code || 'Unknown',
      control_level: item.control_level || (item.level === 1 ? 'Normal' : item.level === 2 ? 'Abnormal' : `Level ${item.level}`),
      target_mean: Number(item.target_mean) || 0,
      standard_deviation: Number(item.standard_deviation ?? item.target_sd) || 0.1,
      unit: item.unit || '',
      expiration_date: item.expiration_date || '',
      manufacturer: item.manufacturer || item.control_name || 'Standard Control',
      active: item.active ?? item.is_active ?? true,
      created_at: item.created_at ? String(item.created_at) : undefined
    }));
  },

  async createLot(lot: CreateQcLotInput): Promise<{ id: number }> {
    const res = await api.post('/qc/lots', lot);
    return res.data;
  },

  async getRuns(lotId: number, limit = 50): Promise<QcRun[]> {
    const res = await api.get('/qc/runs', { params: { lot_id: lotId, limit } });
    const raw = res.data?.data || res.data?.runs || [];
    return raw.map((item: any) => ({
      id: item.id,
      lot_id: item.lot_id,
      value: Number(item.value) || 0,
      z_score: Number(item.z_score) || 0,
      run_time: item.run_time || (item.created_at ? new Date(item.created_at * 1000).toLocaleString() : new Date().toLocaleString()),
      operator_name: item.operator_name || item.operator || 'Lab Specialist',
      status: (item.status === 'VIOLATION' || item.status === 'REJECTED') ? 'REJECTED' : (item.status === 'WARNING' ? 'WARNING' : 'ACCEPTED'),
      rules_violated: Array.isArray(item.rules_violated) ? item.rules_violated : (item.rule_violated ? [item.rule_violated] : []),
      corrective_action: item.corrective_action,
      resolved_by: item.resolved_by,
      resolved_at: item.resolved_at
    }));
  },

  async recordRun(data: RecordQcRunInput): Promise<{
    id: number;
    value: number;
    z_score: number;
    status: 'ACCEPTED' | 'WARNING' | 'REJECTED';
    rules_violated: string[];
  }> {
    const res = await api.post('/qc/runs', data);
    return res.data;
  },

  async recordCorrectiveAction(runId: number, correctiveAction: string): Promise<{ success: boolean }> {
    const res = await api.post(`/qc/runs/${runId}/capa`, { corrective_action: correctiveAction });
    return res.data;
  }
};

export default qcService;
