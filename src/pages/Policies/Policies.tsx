import { useState, useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { DataTable } from '@/components/common/DataTable';
import { StatusBadge } from '@/components/common/StatusBadge';
import { useAuth } from '@/hooks/useAuth';
import { policiesApi } from '@/api/policies';
import { apiErrorMessage } from '@/utils/apiErrors';
import type { Policy } from '@/types';
import { PolicyFormModal } from './PolicyFormModal';
import { EditPolicyModal } from './EditPolicyModal';

const KIND_LABELS: Record<string, string> = {
  ima: 'IMA',
  measured_boot: 'Measured Boot',
};

const LIST_FAILED_MESSAGE = 'Failed to load policies. Check the backend connection and retry.';

type ComposerState =
  | { view: 'none' }
  | { view: 'form'; mode: 'create' | 'import' }
  | { view: 'edit'; policy: Policy };

const PRIMARY_BUTTON_STYLE: React.CSSProperties = {
  padding: '8px 20px',
  background: 'var(--color-primary)',
  color: 'white',
  border: 'none',
  borderRadius: 'var(--radius-sm)',
  fontSize: '14px',
  fontWeight: 500,
  cursor: 'pointer',
};

const SECONDARY_BUTTON_STYLE: React.CSSProperties = {
  padding: '8px 20px',
  background: 'var(--color-surface)',
  color: 'var(--color-text)',
  border: '1px solid var(--color-border)',
  borderRadius: 'var(--radius-sm)',
  fontSize: '14px',
  cursor: 'pointer',
};

const EDIT_BUTTON_STYLE: React.CSSProperties = {
  padding: '4px 12px',
  background: 'var(--color-surface)',
  color: 'var(--color-text)',
  border: '1px solid var(--color-border)',
  borderRadius: 'var(--radius-sm)',
  fontSize: '12px',
  cursor: 'pointer',
};

export function Policies() {
  const { isAdmin } = useAuth();
  const [search, setSearch] = useState('');
  const [composer, setComposer] = useState<ComposerState>({ view: 'none' });

  const { data, isLoading, isError, error } = useQuery({
    queryKey: ['policies'],
    queryFn: () => policiesApi.list(),
    select: (res) => res.data,
  });

  const normalizedSearch = search.trim().toLowerCase();

  const items = useMemo(() => {
    const raw = Array.isArray(data) ? data : [];
    const seen = new Set<string>();
    const unique = raw.filter((p) => {
      if (seen.has(p.id)) return false;
      seen.add(p.id);
      return true;
    });
    if (!normalizedSearch) return unique;
    return unique.filter((p) => p.name.toLowerCase().includes(normalizedSearch));
  }, [data, normalizedSearch]);

  const columns = useMemo(() => {
    const base = [
      { key: 'name', header: 'Name', sortable: true },
      {
        key: 'kind',
        header: 'Type',
        sortable: true,
        render: (row: Policy) => (
          <StatusBadge label={KIND_LABELS[row.kind] ?? row.kind ?? '--'} variant="info" />
        ),
      },
      { key: 'checksum', header: 'Checksum', render: (row: Policy) => (
        <span style={{ fontFamily: 'monospace', fontSize: '12px' }}>
          {row.checksum ? `${row.checksum.substring(0, 12)}...` : '--'}
        </span>
      )},
      { key: 'updated_at', header: 'Last Updated', sortable: true },
    ];
    if (!isAdmin()) return base;
    return [...base, {
      key: 'actions',
      header: 'Actions',
      render: (row: Policy) => (
        <button
          type="button"
          style={EDIT_BUTTON_STYLE}
          aria-label={`Edit policy ${row.name}`}
          onClick={() => setComposer({ view: 'edit', policy: row })}
        >
          Edit
        </button>
      ),
    }];
  }, [isAdmin]);

  return (
    <div>
      <div className="page-header">
        <h1 className="page-header__title">Policies</h1>
        <p className="page-header__subtitle">
          View IMA and Measured Boot policies managed by Keylime
        </p>
      </div>

      <div className="section" style={{ display: 'flex', gap: '12px', alignItems: 'center', padding: '12px 20px' }}>
        <input
          type="search"
          placeholder="Search policies..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          style={{
            flex: 1,
            padding: '8px 12px',
            border: '1px solid var(--color-border)',
            borderRadius: 'var(--radius-sm)',
            fontSize: '14px',
            color: 'var(--color-text)',
            background: 'var(--color-surface)',
          }}
          aria-label="Search policies"
        />
        {isAdmin() && (
          <>
            <button
              type="button"
              style={PRIMARY_BUTTON_STYLE}
              onClick={() => setComposer({ view: 'form', mode: 'create' })}
            >
              New Policy
            </button>
            <button
              type="button"
              style={SECONDARY_BUTTON_STYLE}
              onClick={() => setComposer({ view: 'form', mode: 'import' })}
            >
              Import
            </button>
          </>
        )}
      </div>

      {isError ? (
        <div className="placeholder" role="alert">
          <div className="placeholder__text">{apiErrorMessage(error, LIST_FAILED_MESSAGE)}</div>
        </div>
      ) : isLoading ? (
        <div className="placeholder">
          <div className="placeholder__text">Loading policies...</div>
        </div>
      ) : (
        <DataTable<Policy>
          columns={columns}
          data={items}
          keyField="id"
        />
      )}

      {composer.view === 'form' && (
        <PolicyFormModal
          mode={composer.mode}
          onCancel={() => setComposer({ view: 'none' })}
          onCreated={() => setComposer({ view: 'none' })}
        />
      )}
      {composer.view === 'edit' && (
        <EditPolicyModal
          policy={composer.policy}
          onCancel={() => setComposer({ view: 'none' })}
          onDone={() => setComposer({ view: 'none' })}
        />
      )}
    </div>
  );
}
