import { describe, it, expect, vi, beforeEach } from 'vitest';

const mockGet = vi.fn().mockResolvedValue({ data: {} });
const mockPut = vi.fn().mockResolvedValue({ data: {} });

vi.mock('../client', () => ({
  default: {
    get: (...args: unknown[]) => mockGet(...args),
    put: (...args: unknown[]) => mockPut(...args),
  },
}));

import { notificationsApi } from '../notifications';

beforeEach(() => vi.clearAllMocks());

describe('notificationsApi', () => {
  it('list calls GET without params by default and opts out of auth redirects', async () => {
    await notificationsApi.list();
    expect(mockGet).toHaveBeenCalledWith('/alerts/notifications', {
      params: undefined,
      skipAuthRedirect: true,
    });
  });

  it('list calls GET with filters', async () => {
    await notificationsApi.list({ agent_id: 'agent-1', type: 'comm_error', severity: 'critical', page: 2, per_page: 25 });
    expect(mockGet).toHaveBeenCalledWith('/alerts/notifications', {
      params: { agent_id: 'agent-1', type: 'comm_error', severity: 'critical', page: 2, per_page: 25 },
      skipAuthRedirect: true,
    });
  });

  it('markRead calls PUT with notification id', async () => {
    await notificationsApi.markRead('notif-1');
    expect(mockPut).toHaveBeenCalledWith('/alerts/notifications/notif-1/read');
  });
});
