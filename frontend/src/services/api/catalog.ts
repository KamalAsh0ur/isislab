import { TestDefinition, TestProfile } from '../../types/catalog';
import api from '../api';

export const CatalogService = {
  // Test Definitions
  listTestDefinitions: () => 
    api.get<{ data: TestDefinition[] }>('/catalog/tests').then(res => res.data),

  getTestDefinition: (id: number) =>
    api.get<{ data: TestDefinition }>(`/catalog/tests/${id}`).then(res => res.data),

  createTestDefinition: (def: Partial<TestDefinition>) =>
    api.post<{ status: string }>('/catalog/tests', def).then(res => res.data),

  updateTestDefinition: (id: number, def: Partial<TestDefinition>) =>
    api.put<{ status: string }>(`/catalog/tests/${id}`, def).then(res => res.data),

  // Test Profiles
  listTestProfiles: () =>
    api.get<{ data: TestProfile[] }>('/catalog/profiles').then(res => res.data),

  getTestProfile: (id: number) =>
    api.get<{ data: TestProfile }>(`/catalog/profiles/${id}`).then(res => res.data),

  createTestProfile: (profile: Partial<TestProfile>) =>
    api.post<{ status: string }>('/catalog/profiles', profile).then(res => res.data),

  updateTestProfile: (id: number, profile: Partial<TestProfile>) =>
    api.put<{ status: string }>(`/catalog/profiles/${id}`, profile).then(res => res.data),
};
