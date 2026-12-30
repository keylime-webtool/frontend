import { useMutation, useQueryClient } from '@tanstack/react-query';
import { notificationsApi } from '@/api/notifications';
import type {
  BulkMarkReadRequest,
  BulkMarkReadResponse,
  NotificationRecord,
  PaginatedResponse,
} from '@/types';

function markManyRead(
  data: PaginatedResponse<NotificationRecord> | undefined,
  ids: Set<string> | 'all',
  filterMatch?: (n: NotificationRecord) => boolean,
): PaginatedResponse<NotificationRecord> | undefined {
  if (!data || !Array.isArray(data.items)) return data;
  return {
    ...data,
    items: data.items.map((item) => {
      const shouldMark =
        ids === 'all' ? (filterMatch ? filterMatch(item) : true) : ids.has(item.id);
      if (shouldMark && !item.read_at) return { ...item, read_at: new Date().toISOString() };
      return item;
    }),
  };
}

export function useBulkMarkNotificationRead(
  filterMatch?: (n: NotificationRecord) => boolean,
) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (req: BulkMarkReadRequest) => notificationsApi.bulkMarkRead(req),
    onMutate: async (req) => {
      const previous = queryClient.getQueriesData({ queryKey: ['notifications'] });
      const ids = 'ids' in req ? new Set(req.ids) : 'all';
      queryClient.setQueriesData<PaginatedResponse<NotificationRecord>>(
        { queryKey: ['notifications'] },
        (data) => markManyRead(data, ids as Set<string> | 'all', filterMatch),
      );
      return { previous };
    },
    onError: (_err, _req, ctx) => {
      ctx?.previous.forEach(([k, d]) => queryClient.setQueryData(k, d));
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['notifications'] }),
  });
}

export type BulkResult = BulkMarkReadResponse;
