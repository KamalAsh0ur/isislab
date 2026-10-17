import { describe, it, expect, beforeEach } from 'vitest';
import { isDemoMode, setDemoMode, loadDemoDB, resetDemoDB, handleDemoRequest } from '../services/demoAdapter';
import type { InternalAxiosRequestConfig } from 'axios';

describe('Vercel Interactive Web Demo Engine', () => {
  beforeEach(() => {
    localStorage.clear();
    setDemoMode(false);
  });

  it('detects demo mode via setDemoMode and localStorage', () => {
    expect(isDemoMode()).toBe(false);
    setDemoMode(true);
    expect(isDemoMode()).toBe(true);
    setDemoMode(false);
    expect(isDemoMode()).toBe(false);
  });

  it('loads and resets initial demo database', () => {
    const db = loadDemoDB();
    expect(db.patients.length).toBeGreaterThan(0);
    expect(db.orders.length).toBeGreaterThan(0);
    expect(db.b2bClients.length).toBeGreaterThan(0);

    // Modify and reset
    db.patients.push({ id: 999, first_name: 'Test', last_name: 'Patient' });
    resetDemoDB();
    const freshDb = loadDemoDB();
    expect(freshDb.patients.find((p) => p.id === 999)).toBeUndefined();
  });

  it('handles /health in demo mode', async () => {
    const config: InternalAxiosRequestConfig = {
      url: '/health',
      method: 'get',
      headers: {} as any,
    };
    const response = await handleDemoRequest(config);
    expect(response.status).toBe(200);
    expect(response.data.vendor).toBe('ISIS Lab maintainers');
    expect(response.data.name).toContain('ISIS Lab');
  });

  it('handles /system/license with valid enterprise license in demo mode', async () => {
    const config: InternalAxiosRequestConfig = {
      url: '/system/license',
      method: 'get',
      headers: {} as any,
    };
    const response = await handleDemoRequest(config);
    expect(response.status).toBe(200);
    expect(response.data.status).toBe('VALID');
    expect(response.data.is_valid).toBe(true);
    expect(response.data.edition).toBe('ENTERPRISE');
  });

  it('handles /b2b/calculate-pricing with contract override priority', async () => {
    const config: InternalAxiosRequestConfig = {
      url: '/b2b/calculate-pricing',
      method: 'post',
      data: JSON.stringify({
        client_id: 1, // Al-Salam Hospital
        test_definition_id: 1, // CBC
        catalog_price: 150.0,
      }),
      headers: {} as any,
    };
    const response = await handleDemoRequest(config);
    expect(response.status).toBe(200);
    // Hospital has price override 90.0 for test 1
    expect(response.data.data.final_price).toBe(90.0);
    expect(response.data.data.rule_applied).toBe('CLIENT_OVERRIDE');
  });

  it('handles /auth/login returning a demo token and pathologist user', async () => {
    const config: InternalAxiosRequestConfig = {
      url: '/auth/login',
      method: 'post',
      data: JSON.stringify({ username: 'demo', password: 'any' }),
      headers: {} as any,
    };
    const response = await handleDemoRequest(config);
    expect(response.status).toBe(200);
    expect(response.data.token).toBeDefined();
    expect(response.data.user.role).toBe('Administrator');
  });
});
