import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, within, fireEvent } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes, Outlet, useLocation } from 'react-router';
import { Attestations } from '../Attestations';
import type { AttestationFailuresParams, AttestationFailure, PaginatedResponse } from '@/types';

vi.mock('@/api/attestations', () => ({
  attestationsApi: {
    summary: vi.fn().mockResolvedValue({
      data: {
        total_successful: 150,
        total_failed: 5,
        total_timed_out: 3,
        average_latency_ms: 42,
        success_rate: 94.94,
      },
    }),
    failures: vi.fn().mockResolvedValue({
      data: {
        items: [
          {
            agent_id: 'agent-001',
            detail: 'PCR mismatch',
            failure_type: 'pcr_validation',
            severity: 'critical',
            timestamp: '2025-01-01T00:00:00Z',
          },
        ],
        page: 1,
        page_size: 25,
        total_items: 1,
        total_pages: 1,
      },
    }),
    timeline: vi.fn().mockResolvedValue({
      data: [
        { hour: '2025-01-01T00:00:00Z', successful: 10, failed: 2, timed_out: 1 },
        { hour: '2025-01-01T01:00:00Z', successful: 12, failed: 1, timed_out: 0 },
      ],
    }),
    list: vi.fn().mockResolvedValue({
      data: [
        {
          id: 'rec-1',
          agent_id: 'agent-001',
          timestamp: '2025-01-01T00:00:00Z',
          success: false,
          failure_type: 'PCR_MISMATCH',
          failure_reason: 'Agent in Failed state',
          latency_ms: 45,
          verifier_id: 'default',
        },
        {
          id: 'rec-2',
          agent_id: 'agent-002',
          timestamp: '2025-01-01T01:00:00Z',
          success: false,
          failure_type: 'TIMEOUT',
          failure_reason: 'Agent in Timeout state',
          latency_ms: 10000,
          verifier_id: 'default',
        },
      ],
    }),
  },
}));

function OutletWrapper() {
  return <Outlet context={{ timeRange: '24h' }} />;
}

/** Exposes the current URL search so tests can assert ?result= mirroring. */
function LocationProbe() {
  const location = useLocation();
  return <div data-testid="location">{location.search}</div>;
}

function renderAttestations(initialEntry = '/attestations') {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });

  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[initialEntry]}>
        <LocationProbe />
        <Routes>
          <Route element={<OutletWrapper />}>
            <Route path="/attestations" element={<Attestations />} />
          </Route>
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

/** Scopes queries to the section rendered under the given heading. */
async function findSection(heading: string) {
  const title = await screen.findByText(heading);
  return title.closest('.section') as HTMLElement;
}

describe('Attestations', () => {
  it('renders page title and subtitle', () => {
    renderAttestations();
    expect(screen.getByText('Attestation Analytics')).toBeInTheDocument();
    expect(screen.getByText(/Analyze attestation patterns/)).toBeInTheDocument();
  });

  it('renders KPI cards with summary data', async () => {
    renderAttestations();
    expect(await screen.findByText('150')).toBeInTheDocument();
    expect(await screen.findByText('5')).toBeInTheDocument();
    expect(await screen.findByText('3')).toBeInTheDocument();
    expect(await screen.findByText('42ms')).toBeInTheDocument();
    expect(await screen.findByText('94.94%')).toBeInTheDocument();
  });

  it('renders failure categorization with failure events', async () => {
    renderAttestations();
    const section = await findSection('Failure Categorization');
    expect(await within(section).findByText('PCR Validation')).toBeInTheDocument();
    expect(within(section).getByText('PCR mismatch')).toBeInTheDocument();
    expect(within(section).getByRole('link', { name: 'agent-001' })).toBeInTheDocument();
  });

  it('renders section headings', () => {
    renderAttestations();
    expect(screen.getByText('Failure Categorization')).toBeInTheDocument();
    expect(screen.getByText('Hourly Volume')).toBeInTheDocument();
    expect(screen.getByText('Correlated Incidents')).toBeInTheDocument();
  });

  it('renders the stored failed attestation records for the range (FR-024 drill-down)', async () => {
    renderAttestations();
    const section = await findSection('Failed Attestation Records');
    // Agent UUIDs link to the agent detail page (FR-082 pattern).
    const agentLink = await within(section).findByRole('link', { name: 'agent-001' });
    expect(agentLink).toHaveAttribute('href', '/agents/agent-001');
    expect(within(section).getByRole('link', { name: 'agent-002' })).toBeInTheDocument();
    // Failure type and reason are rendered per record.
    expect(within(section).getByText('PCR Mismatch')).toBeInTheDocument();
    expect(within(section).getByText('Timeout')).toBeInTheDocument();
    expect(within(section).getByText('Agent in Failed state')).toBeInTheDocument();
    expect(within(section).getByText('Agent in Timeout state')).toBeInTheDocument();
  });

  it('shows a placeholder when no failed attestation records exist', async () => {
    const { attestationsApi } = await import('@/api/attestations');
    vi.mocked(attestationsApi.list).mockResolvedValueOnce({ data: [] } as never);
    renderAttestations();
    expect(await screen.findByText('No failed attestations recorded in this range')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'agent-001' })).not.toBeInTheDocument();
  });

  it('?result=failed shows only genuine failures, excluding timeouts', async () => {
    renderAttestations('/attestations?result=failed');
    const section = await findSection('Failed Attestation Records');
    expect(await within(section).findByRole('link', { name: 'agent-001' })).toBeInTheDocument();
    expect(within(section).queryByRole('link', { name: 'agent-002' })).not.toBeInTheDocument();
    expect(within(section).getByText('PCR Mismatch')).toBeInTheDocument();
    expect(within(section).queryByText('Timeout')).not.toBeInTheDocument();
  });

  it('?result=timed_out shows only timeout records under a matching heading', async () => {
    renderAttestations('/attestations?result=timed_out');
    const section = await findSection('Timed-Out Attestation Records');
    expect(await within(section).findByRole('link', { name: 'agent-002' })).toBeInTheDocument();
    expect(within(section).queryByRole('link', { name: 'agent-001' })).not.toBeInTheDocument();
    expect(within(section).getByText('Timeout')).toBeInTheDocument();
    expect(within(section).queryByText('PCR Mismatch')).not.toBeInTheDocument();
  });

  it('?result=failed scopes the Failure Categorization request to genuine failures', async () => {
    renderAttestations('/attestations?result=failed');
    await findSection('Failure Categorization');
    const { attestationsApi } = await import('@/api/attestations');
    expect(vi.mocked(attestationsApi.failures)).toHaveBeenCalledWith('24h', {
      page: 1,
      page_size: 25,
      result: 'failed',
    });
  });

  it('?result=timed_out scopes the Failure Categorization request to timeouts', async () => {
    renderAttestations('/attestations?result=timed_out');
    await findSection('Failure Categorization');
    const { attestationsApi } = await import('@/api/attestations');
    expect(vi.mocked(attestationsApi.failures)).toHaveBeenCalledWith('24h', {
      page: 1,
      page_size: 25,
      result: 'timed_out',
    });
  });

  it('?result=timed_out shows a placeholder when no timeout records exist', async () => {
    const { attestationsApi } = await import('@/api/attestations');
    vi.mocked(attestationsApi.list).mockResolvedValueOnce({
      data: [
        {
          id: 'rec-1',
          agent_id: 'agent-001',
          timestamp: '2025-01-01T00:00:00Z',
          success: false,
          failure_type: 'PCR_MISMATCH',
          failure_reason: 'Agent in Failed state',
          latency_ms: 45,
          verifier_id: 'default',
        },
      ],
    } as never);
    renderAttestations('/attestations?result=timed_out');
    expect(await screen.findByText('No timed-out attestations recorded in this range')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'agent-001' })).not.toBeInTheDocument();
  });

  it('renders 100.0% for perfect success rate', async () => {
    const { attestationsApi } = await import('@/api/attestations');
    vi.mocked(attestationsApi.summary).mockResolvedValueOnce({
      data: {
        total_successful: 100,
        total_failed: 0,
        total_timed_out: 0,
        average_latency_ms: 10,
        success_rate: 100,
      },
    } as never);
    renderAttestations();
    expect(await screen.findByText('100.0%')).toBeInTheDocument();
  });

  it('renders Timed Out KPI card', async () => {
    renderAttestations();
    expect(await screen.findByText('Timed Out')).toBeInTheDocument();
  });

  it('renders hourly volume section heading', () => {
    renderAttestations();
    expect(screen.getByText('Hourly Volume')).toBeInTheDocument();
  });

  describe('FR-110 result-filter toggle cards', () => {
    it('clicking the Failed card applies the failed filter without navigating', async () => {
      renderAttestations();
      fireEvent.click(screen.getByRole('button', { name: /Failed/ }));
      const section = await findSection('Failed Attestation Records');
      expect(await within(section).findByRole('link', { name: 'agent-001' })).toBeInTheDocument();
      expect(within(section).queryByRole('link', { name: 'agent-002' })).not.toBeInTheDocument();
      expect(screen.getByTestId('location')).toHaveTextContent('result=failed');
    });

    it('clicking the Timed Out card applies the timed-out filter', async () => {
      renderAttestations();
      fireEvent.click(screen.getByRole('button', { name: /Timed Out/ }));
      const section = await findSection('Timed-Out Attestation Records');
      expect(await within(section).findByRole('link', { name: 'agent-002' })).toBeInTheDocument();
      expect(within(section).queryByRole('link', { name: 'agent-001' })).not.toBeInTheDocument();
      expect(screen.getByTestId('location')).toHaveTextContent('result=timed_out');
    });

    it('highlights only the active filter card', () => {
      renderAttestations();
      const failedCard = screen.getByRole('button', { name: /Failed/ });
      const timedOutCard = screen.getByRole('button', { name: /Timed Out/ });
      fireEvent.click(failedCard);
      expect(failedCard).toHaveAttribute('aria-pressed', 'true');
      expect(failedCard).toHaveClass('kpi-card--active');
      expect(timedOutCard).toHaveAttribute('aria-pressed', 'false');
      expect(timedOutCard).not.toHaveClass('kpi-card--active');
    });

    it('clicking the active card again clears the filter and restores all records', async () => {
      renderAttestations();
      const failedCard = screen.getByRole('button', { name: /Failed/ });
      fireEvent.click(failedCard);
      fireEvent.click(failedCard);
      const section = await findSection('Failed Attestation Records');
      expect(await within(section).findByRole('link', { name: 'agent-001' })).toBeInTheDocument();
      expect(within(section).getByRole('link', { name: 'agent-002' })).toBeInTheDocument();
      expect(failedCard).toHaveAttribute('aria-pressed', 'false');
      expect(failedCard).not.toHaveClass('kpi-card--active');
      expect(screen.getByTestId('location')).not.toHaveTextContent('result');
    });

    it('activating Timed Out deactivates a previously active Failed filter', async () => {
      renderAttestations();
      fireEvent.click(screen.getByRole('button', { name: /Failed/ }));
      fireEvent.click(screen.getByRole('button', { name: /Timed Out/ }));
      const section = await findSection('Timed-Out Attestation Records');
      expect(await within(section).findByRole('link', { name: 'agent-002' })).toBeInTheDocument();
      expect(screen.getByTestId('location')).toHaveTextContent('result=timed_out');
      expect(screen.getByTestId('location')).not.toHaveTextContent('result=failed');
    });

    it('Successful, Avg Latency, and Success Rate cards are not interactive', () => {
      renderAttestations();
      expect(screen.queryByRole('button', { name: /Successful/ })).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: /Avg Latency/ })).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: /Success Rate/ })).not.toBeInTheDocument();
    });

    it('restores the timed-out filter from the URL on load', async () => {
      renderAttestations('/attestations?result=timed_out');
      expect(screen.getByRole('button', { name: /Timed Out/ })).toHaveAttribute('aria-pressed', 'true');
      const section = await findSection('Timed-Out Attestation Records');
      expect(await within(section).findByRole('link', { name: 'agent-002' })).toBeInTheDocument();
      expect(within(section).queryByRole('link', { name: 'agent-001' })).not.toBeInTheDocument();
    });

    it('ignores an unknown ?result= value instead of filtering', async () => {
      renderAttestations('/attestations?result=bogus');
      const section = await findSection('Failed Attestation Records');
      expect(await within(section).findByRole('link', { name: 'agent-001' })).toBeInTheDocument();
      expect(within(section).getByRole('link', { name: 'agent-002' })).toBeInTheDocument();
    });
  });

  describe('FR-111 paginated failure categorization list', () => {
    const TOTAL_FAILURES = 500;

    function paginatedFailures(
      items: AttestationFailure[],
      { page = 1, pageSize = 25, totalItems = items.length, totalPages }: {
        page?: number;
        pageSize?: number;
        totalItems?: number;
        totalPages?: number;
      } = {},
    ): PaginatedResponse<AttestationFailure> {
      return {
        items,
        page,
        page_size: pageSize,
        total_items: totalItems,
        total_pages: totalPages ?? Math.max(1, Math.ceil(totalItems / pageSize)),
      };
    }

    function failureEvent(agentId: string): AttestationFailure {
      return {
        agent_id: agentId,
        detail: 'Agent in Failed state',
        failure_type: 'PCR_MISMATCH',
        severity: 'CRITICAL',
        timestamp: '2025-01-01T00:00:00Z',
      };
    }

    /** Mirrors FR-112: echoes the requested page; beyond the last page
     * the items are empty but the totals stay correct. */
    beforeEach(async () => {
      const { attestationsApi } = await import('@/api/attestations');
      vi.mocked(attestationsApi.failures).mockImplementation(((
        _timeRange: string | undefined,
        params: AttestationFailuresParams = {},
      ) => {
        const page = params.page ?? 1;
        const pageSize = params.page_size ?? 25;
        const totalPages = Math.ceil(TOTAL_FAILURES / pageSize);
        const items = page > totalPages ? [] : [failureEvent(`agent-page-${page}`)];
        return Promise.resolve({ data: paginatedFailures(items, { page, pageSize, totalItems: TOTAL_FAILURES, totalPages }) });
      }) as never);
    });

    it('requests the first page with the default page size on load', async () => {
      renderAttestations();
      await screen.findByText('agent-page-1');
      const { attestationsApi } = await import('@/api/attestations');
      expect(vi.mocked(attestationsApi.failures)).toHaveBeenCalledWith('24h', {
        page: 1,
        page_size: 25,
        result: undefined,
      });
    });

    it('fetches the requested page through the Next/Previous controls', async () => {
      renderAttestations();
      await screen.findByText('agent-page-1');
      fireEvent.click(screen.getByRole('button', { name: 'Next' }));
      expect(await screen.findByText('agent-page-2')).toBeInTheDocument();
      expect(screen.getByTestId('location')).toHaveTextContent('page=2');
      const { attestationsApi } = await import('@/api/attestations');
      expect(vi.mocked(attestationsApi.failures)).toHaveBeenCalledWith('24h', {
        page: 2,
        page_size: 25,
        result: undefined,
      });
      fireEvent.click(screen.getByRole('button', { name: 'Previous' }));
      expect(await screen.findByText('agent-page-1')).toBeInTheDocument();
      expect(screen.getByTestId('location')).not.toHaveTextContent('page=');
    });

    it('jumps to the first and last page through the First/Last controls', async () => {
      renderAttestations('/attestations?page=2&page_size=50');
      await screen.findByText('agent-page-2');
      fireEvent.click(screen.getByRole('button', { name: 'First' }));
      expect(await screen.findByText('agent-page-1')).toBeInTheDocument();
      fireEvent.click(screen.getByRole('button', { name: 'Last' }));
      expect(await screen.findByText('agent-page-10')).toBeInTheDocument();
      expect(screen.getByTestId('location')).toHaveTextContent('page=10');
    });

    it('requests the new page size and resets to page 1 when entries per page changes', async () => {
      renderAttestations('/attestations?page=2&page_size=10');
      await screen.findByText('agent-page-2');
      fireEvent.change(screen.getByLabelText('Entries per page'), { target: { value: '50' } });
      expect(await screen.findByText('agent-page-1')).toBeInTheDocument();
      const { attestationsApi } = await import('@/api/attestations');
      expect(vi.mocked(attestationsApi.failures)).toHaveBeenLastCalledWith('24h', {
        page: 1,
        page_size: 50,
        result: undefined,
      });
      expect(screen.getByTestId('location')).toHaveTextContent('page_size=50');
      expect(screen.getByTestId('location')).not.toHaveTextContent('page=2');
    });

    it('renders the pagination footer from backend metadata', async () => {
      renderAttestations('/attestations?page=2&page_size=50');
      await screen.findByText('agent-page-2');
      expect(screen.getByText('Showing 51-100 of 500 failures | Page 2 of 10')).toBeInTheDocument();
    });

    it('resets to page 1 when the FR-110 result filter changes', async () => {
      renderAttestations('/attestations?page=3');
      await screen.findByText('agent-page-3');
      fireEvent.click(screen.getByRole('button', { name: /Timed Out/ }));
      expect(await screen.findByText('agent-page-1')).toBeInTheDocument();
      const { attestationsApi } = await import('@/api/attestations');
      expect(vi.mocked(attestationsApi.failures)).toHaveBeenLastCalledWith('24h', {
        page: 1,
        page_size: 25,
        result: 'timed_out',
      });
    });

    it('restores result, page, and page size from the URL on load', async () => {
      renderAttestations('/attestations?result=failed&page=2&page_size=50');
      await screen.findByText('agent-page-2');
      const { attestationsApi } = await import('@/api/attestations');
      expect(vi.mocked(attestationsApi.failures)).toHaveBeenCalledWith('24h', {
        page: 2,
        page_size: 50,
        result: 'failed',
      });
    });

    it('keeps the FR-082 agent hyperlink on the rendered page', async () => {
      renderAttestations('/attestations?page=2');
      const section = await findSection('Failure Categorization');
      const agentLink = await within(section).findByRole('link', { name: 'agent-page-2' });
      expect(agentLink).toHaveAttribute('href', '/agents/agent-page-2');
    });

    it('shows the empty state and hides pagination for an empty result set', async () => {
      const { attestationsApi } = await import('@/api/attestations');
      vi.mocked(attestationsApi.failures).mockResolvedValueOnce(
        { data: paginatedFailures([], { totalItems: 0, totalPages: 0 }) } as never,
      );
      renderAttestations();
      expect(await screen.findByText('No failures recorded')).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Next' })).not.toBeInTheDocument();
    });

    it('moves to the last valid page when the requested page is beyond the end', async () => {
      const { attestationsApi } = await import('@/api/attestations');
      vi.mocked(attestationsApi.failures).mockResolvedValueOnce(
        { data: paginatedFailures([], { page: 7, pageSize: 25, totalItems: 120, totalPages: 5 }) } as never,
      );
      renderAttestations('/attestations?page=7');
      expect(await screen.findByText('agent-page-5')).toBeInTheDocument();
      expect(screen.getByTestId('location')).toHaveTextContent('page=5');
      expect(vi.mocked(attestationsApi.failures)).toHaveBeenLastCalledWith('24h', {
        page: 5,
        page_size: 25,
        result: undefined,
      });
    });

    it('degrades to a single client-filtered page against a pre-FR-112 backend', async () => {
      const { attestationsApi } = await import('@/api/attestations');
      vi.mocked(attestationsApi.failures).mockResolvedValueOnce({
        data: [
          { agent_id: 'agent-001', detail: 'Agent in QuoteInvalid state', failure_type: 'QUOTE_INVALID', severity: 'CRITICAL', timestamp: '2025-01-01T00:00:00Z' },
          { agent_id: 'agent-002', detail: 'Agent in Timeout state', failure_type: 'TIMEOUT', severity: 'MEDIUM', timestamp: '2025-01-01T01:00:00Z' },
        ],
      } as never);
      renderAttestations('/attestations?result=failed');
      const section = await findSection('Failure Categorization');
      expect(await within(section).findByRole('link', { name: 'agent-001' })).toBeInTheDocument();
      expect(within(section).queryByRole('link', { name: 'agent-002' })).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Next' })).not.toBeInTheDocument();
      expect(screen.queryByText(/Showing \d+-\d+ of/)).not.toBeInTheDocument();
    });
  });
});
