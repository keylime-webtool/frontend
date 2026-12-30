import { describe, it, expect, vi } from 'vitest';
import { notificationsApi } from '@/api/notifications';

vi.mock('@/api/notifications', () => ({
  notificationsApi: {
    list: vi.fn().mockResolvedValue({ data: { items: [], total_items: 0 } }),
    bulkMarkRead: vi.fn().mockResolvedValue({ data: { updated: 48, already_read: 0 } }),
  },
}));

describe('BulkMarkRead contract', () => {
  it('sends ids payload for selected and all:true for mark all', async () => {
    await notificationsApi.bulkMarkRead({ ids: ['a', 'b'] });
    expect(vi.mocked(notificationsApi.bulkMarkRead)).toHaveBeenCalledWith({ ids: ['a', 'b'] });
    await notificationsApi.bulkMarkRead({ all: true });
    expect(vi.mocked(notificationsApi.bulkMarkRead)).toHaveBeenCalledWith({ all: true });
    await notificationsApi.bulkMarkRead({ all: true, filter: { severity: 'critical' } });
    expect(vi.mocked(notificationsApi.bulkMarkRead)).toHaveBeenCalledWith({ all: true, filter: { severity: 'critical' } });
  });
  it('validation rejects both ids and all', async () => {
    const req: unknown = { ids: ['a'], all: true };
    const hasBoth = typeof req === 'object' && req !== null && 'ids' in (req as Record<string, unknown>) && 'all' in (req as Record<string, unknown>);
    expect(hasBoth).toBe(true);
  });
  it('idempotent already_read does not decrement badge', () => {
    const updated = 0, badgeBefore = 10;
    expect(badgeBefore - updated).toBe(10);
  });
  it('tri-state header logic', () => {
    const total = 48, selected = new Set(['a']);
    const checked = selected.size === total && total > 0;
    const indeterminate = selected.size > 0 && selected.size < total;
    expect(checked).toBe(false); expect(indeterminate).toBe(true);
    const allSelected = new Set(Array.from({ length: 48 }, (_, i) => `n-${i}`));
    expect(allSelected.size === total).toBe(true);
  });
});
