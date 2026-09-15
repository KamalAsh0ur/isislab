import { TestDefinition, TestProfile } from '../../types/catalog';
import { request } from './client';

export const CatalogService = {
  // Test Definitions
  listTestDefinitions: () => 
    request<{ data: TestDefinition[] }>('/api/v1/catalog/tests'),

  getTestDefinition: (id: number) =>
    request<{ data: TestDefinition }>(`/api/v1/catalog/tests/${id}`),

  createTestDefinition: (def: Partial<TestDefinition>) =>
    request<{ status: string }>('/api/v1/catalog/tests', {
      method: 'POST',
      body: JSON.stringify(def),
    }),

  updateTestDefinition: (id: number, def: Partial<TestDefinition>) =>
    request<{ status: string }>(`/api/v1/catalog/tests/${id}`, {
      method: 'PUT',
      body: JSON.stringify(def),
    }),

  // Test Profiles
  listTestProfiles: () =>
    request<{ data: TestProfile[] }>('/api/v1/catalog/profiles'),

  getTestProfile: (id: number) =>
    request<{ data: TestProfile }>(`/api/v1/catalog/profiles/${id}`),

  createTestProfile: (profile: Partial<TestProfile>) =>
    request<{ status: string }>('/api/v1/catalog/profiles', {
      method: 'POST',
      body: JSON.stringify(profile),
    }),

  updateTestProfile: (id: number, profile: Partial<TestProfile>) =>
    request<{ status: string }>(`/api/v1/catalog/profiles/${id}`, {
      method: 'PUT',
      body: JSON.stringify(profile),
    }),
};
