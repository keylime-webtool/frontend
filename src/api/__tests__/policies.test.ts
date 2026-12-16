import { describe, it, expect, vi, beforeEach } from 'vitest';

const mockGet = vi.fn().mockResolvedValue({ data: {} });
const mockPost = vi.fn().mockResolvedValue({ data: {} });
const mockPut = vi.fn().mockResolvedValue({ data: {} });
const mockDelete = vi.fn().mockResolvedValue({ data: {} });

vi.mock('../client', () => ({
  default: {
    get: (...args: unknown[]) => mockGet(...args),
    post: (...args: unknown[]) => mockPost(...args),
    put: (...args: unknown[]) => mockPut(...args),
    delete: (...args: unknown[]) => mockDelete(...args),
  },
}));

import { policiesApi } from '../policies';

beforeEach(() => vi.clearAllMocks());

describe('policiesApi', () => {
  it('list calls GET /policies', async () => {
    await policiesApi.list();
    expect(mockGet).toHaveBeenCalledWith('/policies');
  });

  it('get calls GET /policies/:id', async () => {
    await policiesApi.get('pol-1');
    expect(mockGet).toHaveBeenCalledWith('/policies/pol-1');
  });

  it('create calls POST /policies with name, kind and content', async () => {
    await policiesApi.create({ name: 'new', kind: 'ima', content: 'allowlist...' });
    expect(mockPost).toHaveBeenCalledWith('/policies', {
      name: 'new',
      kind: 'ima',
      content: 'allowlist...',
    });
  });

  it('update calls PUT /policies/:id with content only', async () => {
    await policiesApi.update('pol-1', { content: 'updated content' });
    expect(mockPut).toHaveBeenCalledWith('/policies/pol-1', { content: 'updated content' });
  });

  it('approveChange calls POST /policies/changes/:id/approve', async () => {
    await policiesApi.approveChange('chg-1');
    expect(mockPost).toHaveBeenCalledWith('/policies/changes/chg-1/approve');
  });

  it('delete calls DELETE /policies/:id', async () => {
    await policiesApi.delete('pol-1');
    expect(mockDelete).toHaveBeenCalledWith('/policies/pol-1');
  });

  it('versions calls GET /policies/:id/versions', async () => {
    await policiesApi.versions('pol-1');
    expect(mockGet).toHaveBeenCalledWith('/policies/pol-1/versions');
  });

  it('diff calls GET with v1/v2 params', async () => {
    await policiesApi.diff('pol-1', 1, 3);
    expect(mockGet).toHaveBeenCalledWith('/policies/pol-1/diff', { params: { v1: 1, v2: 3 } });
  });

  it('rollback calls POST /policies/:id/rollback/:version', async () => {
    await policiesApi.rollback('pol-1', 2);
    expect(mockPost).toHaveBeenCalledWith('/policies/pol-1/rollback/2');
  });

  it('impactAnalysis calls POST /policies/:id/impact', async () => {
    await policiesApi.impactAnalysis('pol-1');
    expect(mockPost).toHaveBeenCalledWith('/policies/pol-1/impact');
  });

  it('assignmentMatrix calls GET /policies/assignment-matrix', async () => {
    await policiesApi.assignmentMatrix();
    expect(mockGet).toHaveBeenCalledWith('/policies/assignment-matrix');
  });
});
