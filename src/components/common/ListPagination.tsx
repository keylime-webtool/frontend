const NAV_BUTTON_STYLE: React.CSSProperties = {
  padding: '6px 16px',
  borderRadius: 'var(--radius-sm)',
  border: '1px solid var(--color-border)',
  background: 'var(--color-surface)',
  color: 'var(--color-text)',
};

interface ListPaginationProps {
  page: number;
  pageSize: number;
  totalItems: number;
  totalPages: number;
  onPageChange: (page: number) => void;
  itemLabel?: string;
}

/**
 * FR-111 list footer: a result-range summary backed by the response's
 * pagination metadata plus First/Previous/Next/Last navigation. Hidden
 * for an empty result set.
 */
export function ListPagination({
  page,
  pageSize,
  totalItems,
  totalPages,
  onPageChange,
  itemLabel = 'items',
}: ListPaginationProps) {
  if (totalItems === 0) return null;

  const firstVisibleItem = (page - 1) * pageSize + 1;
  const lastVisibleItem = Math.min(page * pageSize, totalItems);

  return (
    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px', marginTop: '16px' }}>
      <span style={{ fontSize: '14px', color: 'var(--color-text-secondary)' }}>
        Showing {firstVisibleItem}-{lastVisibleItem} of {totalItems} {itemLabel} | Page {page} of {totalPages}
      </span>
      <div style={{ display: 'flex', gap: '8px' }}>
        <button type="button" onClick={() => onPageChange(1)} disabled={page <= 1} style={NAV_BUTTON_STYLE}>
          First
        </button>
        <button type="button" onClick={() => onPageChange(page - 1)} disabled={page <= 1} style={NAV_BUTTON_STYLE}>
          Previous
        </button>
        <button type="button" onClick={() => onPageChange(page + 1)} disabled={page >= totalPages} style={NAV_BUTTON_STYLE}>
          Next
        </button>
        <button type="button" onClick={() => onPageChange(totalPages)} disabled={page >= totalPages} style={NAV_BUTTON_STYLE}>
          Last
        </button>
      </div>
    </div>
  );
}
