import api from './api';

export interface AnalyzerDevice {
  id: number;
  name: string;
  model: string;
  protocol: 'ASTM_1394' | 'HL7_V2' | 'DIRUI_ASCII' | 'RAW_SERIAL' | string;
  connection_type: 'TCP_IP' | 'SERIAL_COM' | string;
  ip_address?: string;
  port?: number;
  serial_port?: string;
  baud_rate?: number;
  status: 'CONNECTED' | 'ONLINE' | 'STANDBY' | 'OFFLINE' | 'ERROR';
  auto_match: boolean;
  created_at?: string;
  last_heartbeat?: string;
}

export interface AnalyzerInboxRecord {
  id: number;
  device_id: number;
  sample_barcode: string;
  test_code: string;
  analyte_name: string;
  raw_value: string;
  unit: string;
  flags: string;
  status: 'PENDING' | 'MATCHED' | 'DISMISSED' | 'ERROR';
  raw_frame: string;
  matched_result_id?: number;
  received_at: string;
}

export interface CreateAnalyzerDeviceInput {
  name: string;
  model: string;
  protocol: string;
  connection_type: string;
  ip_address?: string;
  port?: number;
  serial_port?: string;
  baud_rate?: number;
  auto_match?: boolean;
}

export const analyzerService = {
  async getDevices(): Promise<AnalyzerDevice[]> {
    const res = await api.get('/analyzers');
    const raw = res.data?.data || res.data?.analyzers || [];
    return raw.map((item: any) => ({
      id: item.id,
      name: item.name || 'Analyzer',
      model: item.model || '',
      protocol: item.protocol || 'ASTM_1394',
      connection_type: item.connection_type || 'TCP_IP',
      ip_address: item.ip_address || item.host_ip,
      port: item.port,
      serial_port: item.serial_port || item.com_port,
      baud_rate: item.baud_rate,
      status: item.status === 'LISTENING' ? 'CONNECTED' : (item.status || 'CONNECTED'),
      auto_match: item.auto_match ?? item.is_enabled ?? true,
      created_at: item.created_at ? String(item.created_at) : undefined,
      last_heartbeat: item.last_heartbeat ? String(item.last_heartbeat) : undefined
    }));
  },

  async createDevice(device: CreateAnalyzerDeviceInput): Promise<{ id: number }> {
    const res = await api.post('/analyzers', device);
    return res.data;
  },

  async getInbox(limit = 100): Promise<AnalyzerInboxRecord[]> {
    const res = await api.get('/analyzers/inbox', { params: { limit } });
    const raw = res.data?.data || res.data?.inbox || [];
    return raw.map((item: any) => ({
      id: item.id,
      device_id: item.device_id || item.analyzer_id || 0,
      sample_barcode: item.sample_barcode || item.barcode || '',
      test_code: item.test_code || '',
      analyte_name: item.analyte_name || item.test_name || item.test_code || 'Unknown',
      raw_value: String(item.raw_value ?? item.value ?? ''),
      unit: item.unit || '',
      flags: item.flags || item.abnormal_flag || '',
      status: (item.status === 'COMMITTED' || item.status === 'MATCHED') ? 'MATCHED' : (item.status === 'DISMISSED' ? 'DISMISSED' : 'PENDING'),
      raw_frame: item.raw_frame || '',
      matched_result_id: item.matched_result_id,
      received_at: item.received_at || (item.created_at ? new Date(item.created_at * 1000).toLocaleString() : new Date().toLocaleString())
    }));
  },

  async simulatePacket(deviceId: number, packet: string): Promise<{ staged_records: number; records: AnalyzerInboxRecord[] }> {
    const res = await api.post('/analyzers/simulate-packet', { device_id: deviceId, packet });
    return res.data;
  },

  async matchResult(inboxId: number, targetResultId?: number): Promise<{ success: boolean; result_id?: number }> {
    const res = await api.post(`/analyzers/inbox/${inboxId}/match`, { target_result_id: targetResultId });
    return res.data;
  },

  async dismissResult(inboxId: number): Promise<{ success: boolean }> {
    const res = await api.post(`/analyzers/inbox/${inboxId}/dismiss`);
    return res.data;
  }
};

export default analyzerService;
