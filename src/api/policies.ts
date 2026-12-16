import apiClient from './client';
import type { ImpactAnalysis, Policy, PolicyChange, PolicyKind } from '@/types';

export interface CreatePolicyRequest {
  name: string;
  kind: PolicyKind;
  content: string;
}

export interface UpdatePolicyRequest {
  content: string;
}

export const policiesApi = {
  list() {
    return apiClient.get<Policy[]>('/policies');
  },

  get(policyId: string) {
    return apiClient.get<Policy>(`/policies/${policyId}`);
  },

  create(data: CreatePolicyRequest) {
    return apiClient.post<Policy>('/policies', data);
  },

  update(policyId: string, data: UpdatePolicyRequest) {
    return apiClient.put<PolicyChange>(`/policies/${policyId}`, data);
  },

  approveChange(changeId: string) {
    return apiClient.post<PolicyChange>(`/policies/changes/${changeId}/approve`);
  },

  delete(policyId: string) {
    return apiClient.delete(`/policies/${policyId}`);
  },

  versions(policyId: string) {
    return apiClient.get<Policy[]>(`/policies/${policyId}/versions`);
  },

  diff(policyId: string, v1: number, v2: number) {
    return apiClient.get<string>(`/policies/${policyId}/diff`, {
      params: { v1, v2 },
    });
  },

  rollback(policyId: string, version: number) {
    return apiClient.post<Policy>(`/policies/${policyId}/rollback/${version}`);
  },

  impactAnalysis(policyId: string) {
    return apiClient.post<ImpactAnalysis>(`/policies/${policyId}/impact`);
  },

  assignmentMatrix() {
    return apiClient.get(`/policies/assignment-matrix`);
  },
};
