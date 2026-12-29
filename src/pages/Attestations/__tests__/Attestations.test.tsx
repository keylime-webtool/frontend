import type { ReactNode } from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, within, fireEvent, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes, Outlet, useLocation } from 'react-router';
import { Attestations } from '../Attestations';
import { useVisualizationStore, DEFAULT_FAILURE_PAGE_SIZE, DEFAULT_LIST_PAGE_SIZE } from '@/store/visualizationStore';
import { useAuthStore } from '@/store/authStore';
import type { AttestationFailuresParams, AttestationFailure, PaginatedResponse, Incident, UserRole } from '@/types';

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
        page_size: 5,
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
    incidents: vi.fn().mockResolvedValue({ data: [] }),
    listIncidents: vi.fn().mockResolvedValue({ data: { items: [], page: 1, page_size: 5, total_items: 0, total_pages: 0 } }),
    rollbackPolicy: vi.fn().mockResolvedValue({ data: {} }),
  },
}));

// Recharts' ResponsiveContainer measures 0x0 in jsdom and renders no
// chart children, so stub it to expose each Bar series by its dataKey
// (FR-110/FR-113 hourly-volume series assertions).
vi.mock('recharts', async () => {
  const React = await import('react');
  function ChartContainer({ children }: { children?: ReactNode }) {
    return React.createElement('div', null, children);
  }
  function BarStub({ dataKey, name }: { dataKey?: string; name?: string }) {
    return React.createElement('div', { 'data-testid': `chart-series-${dataKey}` }, name);
  }
  const renderNothing = () => null;
  return {
    BarChart: ChartContainer,
    Bar: BarStub,
    XAxis: renderNothing,
    YAxis: renderNothing,
    CartesianGrid: renderNothing,
    Tooltip: renderNothing,
    Legend: renderNothing,
    ResponsiveContainer: ChartContainer,
  };
});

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

async function importAttestationsApi() {
  const { attestationsApi } = await import('@/api/attestations');
  return attestationsApi;
}

function signInAs(role: UserRole) {
  useAuthStore.setState({
    user: { id: `${role}-1`, name: `${role} user`, role },
    isAuthenticated: true,
  });
}

function signOut() {
  useAuthStore.setState({ user: null, isAuthenticated: false });
}

// The FR-111 page-size preference lives in the visualization store and
// persists across tests via localStorage; reset it so every test starts
// from the 5-entry default.
beforeEach(() => {
  useVisualizationStore.setState({ failureListPageSize: DEFAULT_FAILURE_PAGE_SIZE, incidentListPageSize: DEFAULT_LIST_PAGE_SIZE });
  signOut();
});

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

  it('renders exactly one unified Failures list heading (FR-114)', async () => {
    renderAttestations();
    await findSection('Failures');
    expect(screen.queryByText('Failure Categorization')).not.toBeInTheDocument();
    expect(screen.queryByText(/Attestation Records/)).not.toBeInTheDocument();
  });

  it('renders the unified Failures list with failure events', async () => {
    renderAttestations();
    const section = await findSection('Failures');
    expect(await within(section).findByText('PCR Validation')).toBeInTheDocument();
    expect(within(section).getByText('PCR mismatch')).toBeInTheDocument();
    expect(within(section).getByRole('link', { name: 'agent-001' })).toBeInTheDocument();
  });

  it('renders the entry timestamp of each failure (FR-114)', async () => {
    renderAttestations();
    const section = await findSection('Failures');
    expect(await within(section).findByText(/2025/)).toBeInTheDocument();
  });

  it('serves the Failures list solely from the paginated failures API (FR-114)', async () => {
    renderAttestations();
    await screen.findByText('agent-001');
    const attestationsApi = await importAttestationsApi();
    expect(vi.mocked(attestationsApi.failures)).toHaveBeenCalled();
    // The deprecated unbounded GET /attestations list no longer exists.
    expect(attestationsApi).not.toHaveProperty('list');
  });

  it('renders section headings', () => {
    renderAttestations();
    expect(screen.getByText('Failures')).toBeInTheDocument();
    expect(screen.getByText('Hourly Volume')).toBeInTheDocument();
    expect(screen.getByText('Correlated Incidents')).toBeInTheDocument();
  });

  it('?result=failed scopes the unified Failures request to genuine failures', async () => {
    renderAttestations('/attestations?result=failed');
    await findSection('Failures');
    const attestationsApi = await importAttestationsApi();
    expect(vi.mocked(attestationsApi.failures)).toHaveBeenCalledWith('24h', {
      page: 1,
      page_size: 5,
      result: 'failed',
    });
  });

  it('?result=timed_out scopes the unified Failures request to timeouts', async () => {
    renderAttestations('/attestations?result=timed_out');
    await findSection('Failures');
    const attestationsApi = await importAttestationsApi();
    expect(vi.mocked(attestationsApi.failures)).toHaveBeenCalledWith('24h', {
      page: 1,
      page_size: 5,
      result: 'timed_out',
    });
  });

  it('renders 100.0% for perfect success rate', async () => {
    const attestationsApi = await importAttestationsApi();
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
      const attestationsApi = await importAttestationsApi();
      await waitFor(() => {
        expect(vi.mocked(attestationsApi.failures)).toHaveBeenLastCalledWith('24h', {
          page: 1,
          page_size: 5,
          result: 'failed',
        });
      });
      expect(screen.getByTestId('location')).toHaveTextContent('result=failed');
    });

    it('clicking the Timed Out card applies the timed-out filter', async () => {
      renderAttestations();
      fireEvent.click(screen.getByRole('button', { name: /Timed Out/ }));
      const attestationsApi = await importAttestationsApi();
      await waitFor(() => {
        expect(vi.mocked(attestationsApi.failures)).toHaveBeenLastCalledWith('24h', {
          page: 1,
          page_size: 5,
          result: 'timed_out',
        });
      });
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

    it('clicking the active card again clears the filter', async () => {
      renderAttestations();
      await screen.findByText('agent-001');
      const failedCard = screen.getByRole('button', { name: /Failed/ });
      fireEvent.click(failedCard);
      const attestationsApi = await importAttestationsApi();
      await waitFor(() => {
        expect(vi.mocked(attestationsApi.failures)).toHaveBeenLastCalledWith('24h', {
          page: 1,
          page_size: 5,
          result: 'failed',
        });
      });
      fireEvent.click(failedCard);
      await waitFor(() => {
        expect(vi.mocked(attestationsApi.failures)).toHaveBeenLastCalledWith('24h', {
          page: 1,
          page_size: 5,
          result: undefined,
        });
      });
      expect(failedCard).toHaveAttribute('aria-pressed', 'false');
      expect(failedCard).not.toHaveClass('kpi-card--active');
      expect(screen.getByTestId('location')).not.toHaveTextContent('result');
    });

    it('activating Timed Out deactivates a previously active Failed filter', async () => {
      renderAttestations();
      fireEvent.click(screen.getByRole('button', { name: /Failed/ }));
      fireEvent.click(screen.getByRole('button', { name: /Timed Out/ }));
      const attestationsApi = await importAttestationsApi();
      await waitFor(() => {
        expect(vi.mocked(attestationsApi.failures)).toHaveBeenLastCalledWith('24h', {
          page: 1,
          page_size: 5,
          result: 'timed_out',
        });
      });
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
      await findSection('Failures');
      const attestationsApi = await importAttestationsApi();
      expect(vi.mocked(attestationsApi.failures)).toHaveBeenCalledWith('24h', {
        page: 1,
        page_size: 5,
        result: 'timed_out',
      });
    });

    it('ignores an unknown ?result= value instead of filtering', async () => {
      renderAttestations('/attestations?result=bogus');
      const section = await findSection('Failures');
      expect(await within(section).findByRole('link', { name: 'agent-001' })).toBeInTheDocument();
      const attestationsApi = await importAttestationsApi();
      expect(vi.mocked(attestationsApi.failures)).toHaveBeenCalledWith('24h', {
        page: 1,
        page_size: 5,
        result: undefined,
      });
    });
  });

  describe('FR-113 "Show All" reset control', () => {
    it('is hidden while no result filter is active', async () => {
      renderAttestations();
      await findSection('Failures');
      expect(screen.queryByRole('button', { name: 'Show All' })).not.toBeInTheDocument();
    });

    it('is displayed for a deep-linked filter', () => {
      renderAttestations('/attestations?result=failed');
      const showAll = screen.getByRole('button', { name: 'Show All' });
      expect(showAll).toBeInTheDocument();
      // FR-113: top right of the page header, outside the KPI grid so
      // the card row alignment is unaffected by the button.
      expect(showAll.closest('.page-header')).not.toBeNull();
      expect(showAll.closest('.kpi-grid')).toBeNull();
    });

    it('clears the filter, resets to page 1, and preserves the page size', async () => {
      renderAttestations('/attestations?result=failed&page=3&page_size=50');
      await findSection('Failures');
      // FR-113 scenario 1: with the failed filter active the hourly
      // chart shows only the failed series.
      const hourly = await findSection('Hourly Volume');
      expect(await within(hourly).findByTestId('chart-series-failed')).toBeInTheDocument();
      expect(within(hourly).queryByTestId('chart-series-successful')).not.toBeInTheDocument();
      expect(within(hourly).queryByTestId('chart-series-timed_out')).not.toBeInTheDocument();
      fireEvent.click(screen.getByRole('button', { name: 'Show All' }));
      const attestationsApi = await importAttestationsApi();
      await waitFor(() => {
        expect(vi.mocked(attestationsApi.failures)).toHaveBeenLastCalledWith('24h', {
          page: 1,
          page_size: 50,
          result: undefined,
        });
      });
      expect(screen.getByTestId('location')).not.toHaveTextContent('result');
      expect(screen.getByTestId('location')).toHaveTextContent('page_size=50');
      expect(screen.getByTestId('location')).not.toHaveTextContent('page=');
      expect(screen.queryByRole('button', { name: 'Show All' })).not.toBeInTheDocument();
      expect(screen.getByRole('button', { name: /Failed/ })).toHaveAttribute('aria-pressed', 'false');
      expect(screen.getByRole('button', { name: /Timed Out/ })).toHaveAttribute('aria-pressed', 'false');
      // FR-113 scenario 1: clearing restores all three chart series.
      const hourlyAfterClear = await findSection('Hourly Volume');
      expect(await within(hourlyAfterClear).findByTestId('chart-series-successful')).toBeInTheDocument();
      expect(within(hourlyAfterClear).getByTestId('chart-series-failed')).toBeInTheDocument();
      expect(within(hourlyAfterClear).getByTestId('chart-series-timed_out')).toBeInTheDocument();
    });

    it('clears the timed-out filter and restores all attestation results', async () => {
      renderAttestations('/attestations?result=timed_out');
      const hourly = await findSection('Hourly Volume');
      expect(await within(hourly).findByTestId('chart-series-timed_out')).toBeInTheDocument();
      expect(within(hourly).queryByTestId('chart-series-successful')).not.toBeInTheDocument();
      expect(within(hourly).queryByTestId('chart-series-failed')).not.toBeInTheDocument();
      expect(screen.getByRole('button', { name: /Timed Out/ })).toHaveAttribute('aria-pressed', 'true');

      fireEvent.click(screen.getByRole('button', { name: 'Show All' }));
      const attestationsApi = await importAttestationsApi();
      await waitFor(() => {
        expect(vi.mocked(attestationsApi.failures)).toHaveBeenLastCalledWith('24h', {
          page: 1,
          page_size: 5,
          result: undefined,
        });
      });
      expect(screen.getByTestId('location')).not.toHaveTextContent('result');
      expect(screen.queryByRole('button', { name: 'Show All' })).not.toBeInTheDocument();
      expect(screen.getByRole('button', { name: /Failed/ })).toHaveAttribute('aria-pressed', 'false');
      expect(screen.getByRole('button', { name: /Timed Out/ })).toHaveAttribute('aria-pressed', 'false');
      // FR-113 scenario 2: the chart again shows every result series.
      const hourlyAfterClear = await findSection('Hourly Volume');
      expect(await within(hourlyAfterClear).findByTestId('chart-series-successful')).toBeInTheDocument();
      expect(within(hourlyAfterClear).getByTestId('chart-series-failed')).toBeInTheDocument();
      expect(within(hourlyAfterClear).getByTestId('chart-series-timed_out')).toBeInTheDocument();
    });

    it('still clears via the active card re-click and hides the button', async () => {
      renderAttestations('/attestations?result=failed');
      expect(screen.getByRole('button', { name: 'Show All' })).toBeInTheDocument();
      const failedCard = screen.getByRole('button', { name: /Failed/ });
      fireEvent.click(failedCard);
      const attestationsApi = await importAttestationsApi();
      await waitFor(() => {
        expect(vi.mocked(attestationsApi.failures)).toHaveBeenLastCalledWith('24h', {
          page: 1,
          page_size: 5,
          result: undefined,
        });
      });
      expect(failedCard).toHaveAttribute('aria-pressed', 'false');
      expect(screen.getByTestId('location')).not.toHaveTextContent('result');
      expect(screen.queryByRole('button', { name: 'Show All' })).not.toBeInTheDocument();
    });
  });

  describe('FR-024 hourly volume chart centering', () => {
    /** Panel located via its heading; the centering wrapper is the
     * title's next sibling so no test ids are needed for layout. */
    async function findHourlyPanelAndWrapper() {
      const panel = await findSection('Hourly Volume');
      const title = within(panel).getByText('Hourly Volume');
      const wrapper = title.nextElementSibling as HTMLElement;
      return { panel, title, wrapper };
    }

    function expectCenteringLayout(panel: HTMLElement, wrapper: HTMLElement) {
      expect(panel.style.display).toBe('flex');
      expect(panel.style.flexDirection).toBe('column');
      expect(wrapper.style.display).toBe('flex');
      expect(wrapper.style.flexDirection).toBe('column');
      expect(wrapper.style.justifyContent).toBe('center');
      // flex: 1 may be exposed as the shorthand or its flex-grow part.
      expect(wrapper.style.flexGrow || wrapper.style.flex).toBe('1');
      expect(wrapper.style.minHeight).toMatch(/^0(px)?$/);
    }

    it('centers the chart vertically below the top-anchored title', async () => {
      renderAttestations();
      const { panel, title, wrapper } = await findHourlyPanelAndWrapper();
      expect(await within(panel).findByTestId('chart-series-successful')).toBeInTheDocument();
      expectCenteringLayout(panel, wrapper);
      expect(wrapper.contains(title)).toBe(false);
      expect(within(wrapper).getByTestId('chart-series-successful')).toBeInTheDocument();
      expect(within(wrapper).getByTestId('chart-series-failed')).toBeInTheDocument();
      expect(within(wrapper).getByTestId('chart-series-timed_out')).toBeInTheDocument();
    });

    it('centers the empty-state placeholder in a taller panel', async () => {
      const attestationsApi = await importAttestationsApi();
      vi.mocked(attestationsApi.timeline).mockResolvedValueOnce({ data: [] } as never);
      renderAttestations();
      const { panel, title, wrapper } = await findHourlyPanelAndWrapper();
      const placeholderText = await within(panel).findByText('Attestation volume bar chart');
      expectCenteringLayout(panel, wrapper);
      expect(wrapper.contains(title)).toBe(false);
      expect(wrapper.contains(placeholderText)).toBe(true);
      expect(within(wrapper).getByText(/Hourly attestation counts with pass\/fail stacking/)).toBeInTheDocument();
    });
  });

  describe('FR-111 paginated unified Failures list', () => {
    const TOTAL_FAILURES = 500;

    function paginatedFailures(
      items: AttestationFailure[],
      { page = 1, pageSize = 5, totalItems = items.length, totalPages }: {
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
      const attestationsApi = await importAttestationsApi();
      vi.mocked(attestationsApi.failures).mockImplementation(((
        _timeRange: string | undefined,
        params: AttestationFailuresParams = {},
      ) => {
        const page = params.page ?? 1;
        const pageSize = params.page_size ?? 5;
        const totalPages = Math.ceil(TOTAL_FAILURES / pageSize);
        const items = page > totalPages ? [] : [failureEvent(`agent-page-${page}`)];
        return Promise.resolve({ data: paginatedFailures(items, { page, pageSize, totalItems: TOTAL_FAILURES, totalPages }) });
      }) as never);
    });

    it('requests the first page with the default page size on load', async () => {
      renderAttestations();
      await screen.findByText('agent-page-1');
      const attestationsApi = await importAttestationsApi();
      expect(vi.mocked(attestationsApi.failures)).toHaveBeenCalledWith('24h', {
        page: 1,
        page_size: 5,
        result: undefined,
      });
    });

    it('shows failures 1-5 with the compact footer by default', async () => {
      renderAttestations();
      expect(await screen.findByText('Showing 1-5 of 500 failures | Page 1 of 100')).toBeInTheDocument();
    });

    it('offers exactly 5, 10, 25, 50, and 100 entries per page, defaulting to 5', async () => {
      renderAttestations();
      await screen.findByText('agent-page-1');
      const selector = screen.getByLabelText('Entries per page');
      expect(selector).toHaveValue('5');
      const values = within(selector).getAllByRole('option').map((option) => option.getAttribute('value'));
      expect(values).toEqual(['5', '10', '25', '50', '100']);
    });

    it('selecting 5 requests page_size=5 and re-renders the first page', async () => {
      renderAttestations('/attestations?page=2&page_size=25');
      await screen.findByText('agent-page-2');
      fireEvent.change(screen.getByLabelText('Entries per page'), { target: { value: '5' } });
      const attestationsApi = await importAttestationsApi();
      await waitFor(() => {
        expect(vi.mocked(attestationsApi.failures)).toHaveBeenLastCalledWith('24h', {
          page: 1,
          page_size: 5,
          result: undefined,
        });
      });
      expect(await screen.findByText('Showing 1-5 of 500 failures | Page 1 of 100')).toBeInTheDocument();
      // The default page size is the canonical (omitted) URL form.
      expect(screen.getByTestId('location')).not.toHaveTextContent('page_size');
    });

    it('changing the FR-110 result filter resets to page 1 and keeps the selected page size', async () => {
      renderAttestations('/attestations?page=3&page_size=50');
      await screen.findByText('agent-page-3');
      fireEvent.click(screen.getByRole('button', { name: /Timed Out/ }));
      const attestationsApi = await importAttestationsApi();
      await waitFor(() => {
        expect(vi.mocked(attestationsApi.failures)).toHaveBeenLastCalledWith('24h', {
          page: 1,
          page_size: 50,
          result: 'timed_out',
        });
      });
    });

    it('persists the selected page size across visits to the view (FR-111)', async () => {
      const firstVisit = renderAttestations();
      await screen.findByText('agent-page-1');
      fireEvent.change(screen.getByLabelText('Entries per page'), { target: { value: '50' } });
      const attestationsApi = await importAttestationsApi();
      await waitFor(() => {
        expect(vi.mocked(attestationsApi.failures)).toHaveBeenLastCalledWith('24h', {
          page: 1,
          page_size: 50,
          result: undefined,
        });
      });
      firstVisit.unmount();
      renderAttestations();
      await waitFor(() => {
        expect(vi.mocked(attestationsApi.failures)).toHaveBeenLastCalledWith('24h', {
          page: 1,
          page_size: 50,
          result: undefined,
        });
      });
      expect(screen.getByLabelText('Entries per page')).toHaveValue('50');
    });

    it('a page_size URL parameter takes precedence over the persisted preference', async () => {
      useVisualizationStore.setState({ failureListPageSize: 50 });
      renderAttestations('/attestations?page_size=10');
      const attestationsApi = await importAttestationsApi();
      await waitFor(() => {
        expect(vi.mocked(attestationsApi.failures)).toHaveBeenCalledWith('24h', {
          page: 1,
          page_size: 10,
          result: undefined,
        });
      });
      expect(screen.getByLabelText('Entries per page')).toHaveValue('10');
    });

    it('fetches the requested page through the Next/Previous controls', async () => {
      renderAttestations();
      await screen.findByText('agent-page-1');
      fireEvent.click(screen.getByRole('button', { name: 'Next' }));
      expect(await screen.findByText('agent-page-2')).toBeInTheDocument();
      expect(screen.getByTestId('location')).toHaveTextContent('page=2');
      const attestationsApi = await importAttestationsApi();
      expect(vi.mocked(attestationsApi.failures)).toHaveBeenCalledWith('24h', {
        page: 2,
        page_size: 5,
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
      const attestationsApi = await importAttestationsApi();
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
      const attestationsApi = await importAttestationsApi();
      expect(vi.mocked(attestationsApi.failures)).toHaveBeenLastCalledWith('24h', {
        page: 1,
        page_size: 5,
        result: 'timed_out',
      });
    });

    it('restores result, page, and page size from the URL on load', async () => {
      renderAttestations('/attestations?result=failed&page=2&page_size=50');
      await screen.findByText('agent-page-2');
      const attestationsApi = await importAttestationsApi();
      expect(vi.mocked(attestationsApi.failures)).toHaveBeenCalledWith('24h', {
        page: 2,
        page_size: 50,
        result: 'failed',
      });
    });

    it('keeps the FR-082 agent hyperlink on a non-first page', async () => {
      renderAttestations('/attestations?page=2');
      const section = await findSection('Failures');
      const agentLink = await within(section).findByRole('link', { name: 'agent-page-2' });
      expect(agentLink).toHaveAttribute('href', '/agents/agent-page-2');
    });

    it('shows the empty state and hides pagination for an empty result set', async () => {
      const attestationsApi = await importAttestationsApi();
      vi.mocked(attestationsApi.failures).mockResolvedValueOnce(
        { data: paginatedFailures([], { totalItems: 0, totalPages: 0 }) } as never,
      );
      renderAttestations();
      expect(await screen.findByText('No failures for the selected period')).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Next' })).not.toBeInTheDocument();
    });

    it('moves to the last valid page when the requested page is beyond the end', async () => {
      const attestationsApi = await importAttestationsApi();
      vi.mocked(attestationsApi.failures).mockResolvedValueOnce(
        { data: paginatedFailures([], { page: 7, pageSize: 25, totalItems: 120, totalPages: 5 }) } as never,
      );
      renderAttestations('/attestations?page=7');
      expect(await screen.findByText('agent-page-5')).toBeInTheDocument();
      expect(screen.getByTestId('location')).toHaveTextContent('page=5');
      expect(vi.mocked(attestationsApi.failures)).toHaveBeenLastCalledWith('24h', {
        page: 5,
        page_size: 5,
        result: undefined,
      });
    });
  });

  describe('FR-026/FR-027/FR-028 Correlated Incidents', () => {
    const INCIDENT_ONE: Incident = {
      id: 'inc-1',
      correlation_type: 'PolicyLinked',
      severity: 'Critical',
      affected_agents: ['agent-001', 'agent-002', 'agent-003'],
      failure_type: 'policy_violation',
      created_at: '2025-01-01T00:00:00Z',
      updated_at: '2025-01-01T00:02:00Z',
      failure_count: 15,
      root_cause: 'Policy production-v2 updated 3 minutes ago — consider rollback',
      recommended_action: 'Rollback policy to previous version',
      audit_link: '/audit?incident=inc-1',
      status: 'open',
    };

    const INCIDENT_UNKNOWN: Incident = {
      id: 'inc-2',
      correlation_type: 'Temporal',
      severity: 'High',
      affected_agents: ['agent-010'],
      failure_type: 'unknown',
      created_at: '2025-01-02T10:00:00Z',
      updated_at: '2025-01-02T10:05:00Z',
      failure_count: 1,
      root_cause: 'Unknown — manual investigation required',
      status: 'open',
    };

    function paginatedIncidents(
      items: Incident[],
      { page = 1, pageSize = 5, totalItems = items.length, totalPages }: {
        page?: number;
        pageSize?: number;
        totalItems?: number;
        totalPages?: number;
      } = {},
    ): PaginatedResponse<Incident> {
      return {
        items,
        page,
        page_size: pageSize,
        total_items: totalItems,
        total_pages: totalPages ?? Math.max(1, Math.ceil(totalItems / pageSize)),
      };
    }

    it('calls listIncidents with incident_page and incident_page_size', async () => {
      renderAttestations();
      await findSection('Correlated Incidents');
      const attestationsApi = await importAttestationsApi();
      expect(vi.mocked(attestationsApi.listIncidents)).toHaveBeenCalledWith({
        page: 1,
        page_size: 5,
        correlation_type: undefined,
      });
    });

    it('renders incidents with humanized failure type, agent count and root cause', async () => {
      const attestationsApi = await importAttestationsApi();
      vi.mocked(attestationsApi.listIncidents).mockResolvedValueOnce({ data: paginatedIncidents([INCIDENT_ONE]) } as never);
      renderAttestations();
      const section = await findSection('Correlated Incidents');
      expect(await within(section).findByText(/Policy Violation/)).toBeInTheDocument();
      expect(within(section).getByText(/3 agents/)).toBeInTheDocument();
      expect(within(section).getByText(/15 events/)).toBeInTheDocument();
      expect(within(section).getByText(/Policy production-v2 updated/)).toBeInTheDocument();
    });

    it('renders agent ID hyperlinks to /agents/:id (FR-082)', async () => {
      const attestationsApi = await importAttestationsApi();
      vi.mocked(attestationsApi.listIncidents).mockResolvedValueOnce({ data: paginatedIncidents([INCIDENT_ONE]) } as never);
      renderAttestations();
      const section = await findSection('Correlated Incidents');
      const link1 = await within(section).findByRole('link', { name: 'agent-001' });
      expect(link1).toHaveAttribute('href', '/agents/agent-001');
      expect(within(section).getByRole('link', { name: 'agent-002' })).toHaveAttribute('href', '/agents/agent-002');
      expect(within(section).getByRole('link', { name: 'agent-003' })).toHaveAttribute('href', '/agents/agent-003');
    });

    it('renders created_at and updated_at timestamps', async () => {
      const attestationsApi = await importAttestationsApi();
      vi.mocked(attestationsApi.listIncidents).mockResolvedValueOnce({ data: paginatedIncidents([INCIDENT_ONE]) } as never);
      renderAttestations();
      const section = await findSection('Correlated Incidents');
      const timestamps = await within(section).findByText(/Created:/);
      expect(timestamps.textContent).toMatch(/2025/);
      expect(within(section).getByText(/Updated:/)).toBeInTheDocument();
    });

    it('shows empty state when no incidents recorded', async () => {
      const attestationsApi = await importAttestationsApi();
      vi.mocked(attestationsApi.listIncidents).mockResolvedValueOnce({ data: paginatedIncidents([], { totalItems: 0, totalPages: 0 }) } as never);
      renderAttestations();
      const section = await findSection('Correlated Incidents');
      expect(await within(section).findByText('No incidents recorded')).toBeInTheDocument();
      expect(within(section).queryByRole('button', { name: 'Rollback Policy' })).not.toBeInTheDocument();
    });

    it('hides rollback action for Viewer (absent from DOM)', async () => {
      const attestationsApi = await importAttestationsApi();
      vi.mocked(attestationsApi.listIncidents).mockResolvedValueOnce({ data: paginatedIncidents([INCIDENT_ONE]) } as never);
      renderAttestations();
      const section = await findSection('Correlated Incidents');
      await within(section).findByText(/Policy Violation/);
      expect(within(section).queryByRole('button', { name: 'Rollback Policy' })).not.toBeInTheDocument();
      expect(within(section).getByText(/Policy production-v2 updated/)).toBeInTheDocument();
    });

    it('shows rollback action for Operator', async () => {
      signInAs('operator');
      const attestationsApi = await importAttestationsApi();
      vi.mocked(attestationsApi.listIncidents).mockResolvedValueOnce({ data: paginatedIncidents([INCIDENT_ONE]) } as never);
      renderAttestations();
      const section = await findSection('Correlated Incidents');
      expect(await within(section).findByRole('button', { name: 'Rollback Policy' })).toBeInTheDocument();
    });

    it('shows rollback action for Admin', async () => {
      signInAs('admin');
      const attestationsApi = await importAttestationsApi();
      vi.mocked(attestationsApi.listIncidents).mockResolvedValueOnce({ data: paginatedIncidents([INCIDENT_ONE]) } as never);
      renderAttestations();
      const section = await findSection('Correlated Incidents');
      expect(await within(section).findByRole('button', { name: 'Rollback Policy' })).toBeInTheDocument();
    });

    it('fires rollbackPolicy with incident id on click', async () => {
      signInAs('operator');
      const attestationsApi = await importAttestationsApi();
      vi.mocked(attestationsApi.listIncidents).mockResolvedValueOnce({ data: paginatedIncidents([INCIDENT_ONE]) } as never);
      renderAttestations();
      const section = await findSection('Correlated Incidents');
      const button = await within(section).findByRole('button', { name: 'Rollback Policy' });
      fireEvent.click(button);
      await waitFor(() => expect(vi.mocked(attestationsApi.rollbackPolicy)).toHaveBeenCalledWith('inc-1'));
    });

    it('renders Unknown root cause when no change is found (FR-027)', async () => {
      const attestationsApi = await importAttestationsApi();
      vi.mocked(attestationsApi.listIncidents).mockResolvedValueOnce({ data: paginatedIncidents([INCIDENT_UNKNOWN]) } as never);
      renderAttestations();
      const section = await findSection('Correlated Incidents');
      expect(await within(section).findByText('Unknown — manual investigation required')).toBeInTheDocument();
    });

    it('renders multiple incidents with correct agent links', async () => {
      const attestationsApi = await importAttestationsApi();
      vi.mocked(attestationsApi.listIncidents).mockResolvedValueOnce({ data: paginatedIncidents([INCIDENT_ONE, INCIDENT_UNKNOWN]) } as never);
      renderAttestations();
      const section = await findSection('Correlated Incidents');
      expect(await within(section).findByText(/Policy Violation/)).toBeInTheDocument();
      expect(within(section).getByText('Unknown — manual investigation required')).toBeInTheDocument();
      expect(within(section).getByRole('link', { name: 'agent-001' })).toBeInTheDocument();
      expect(within(section).getByRole('link', { name: 'agent-010' })).toBeInTheDocument();
    });

    it('shows loading state while incidents are pending', async () => {
      const attestationsApi = await importAttestationsApi();
      vi.mocked(attestationsApi.listIncidents).mockReturnValue(new Promise(() => {}) as never);
      renderAttestations();
      const section = await findSection('Correlated Incidents');
      expect(within(section).getByText('Loading incidents...')).toBeInTheDocument();
    });

    it('keeps incident detail link navigable on every page (FR-027/028)', async () => {
      const attestationsApi = await importAttestationsApi();
      vi.mocked(attestationsApi.listIncidents).mockResolvedValueOnce({ data: paginatedIncidents([INCIDENT_ONE]) } as never);
      renderAttestations();
      const section = await findSection('Correlated Incidents');
      expect(await within(section).findByRole('link', { name: 'View details' })).toHaveAttribute('href', '/attestations/incidents/inc-1');
    });
  });

  describe('FR-121/FR-122 paginated incident list', () => {
    const TOTAL_INCIDENTS = 200;

    function paginatedIncidents(
      items: Incident[],
      { page = 1, pageSize = 5, totalItems = items.length, totalPages }: {
        page?: number;
        pageSize?: number;
        totalItems?: number;
        totalPages?: number;
      } = {},
    ): PaginatedResponse<Incident> {
      return {
        items,
        page,
        page_size: pageSize,
        total_items: totalItems,
        total_pages: totalPages ?? Math.max(1, Math.ceil(totalItems / pageSize)),
      };
    }

    function incidentForPage(page: number): Incident {
      return {
        id: `inc-page-${page}`,
        correlation_type: 'Temporal',
        severity: 'Critical',
        affected_agents: [`incident-agent-${page}`],
        failure_type: 'quote_invalid',
        created_at: '2025-01-01T00:00:00Z',
        updated_at: '2025-01-01T00:01:00Z',
        failure_count: 10,
        root_cause: `Root cause ${page}`,
        status: 'open',
      };
    }

    beforeEach(async () => {
      const attestationsApi = await importAttestationsApi();
      // Reset failures to default empty to avoid cross-pager collisions (FR-111 mock persists)
      vi.mocked(attestationsApi.failures).mockResolvedValue({
        data: { items: [], page: 1, page_size: 5, total_items: 0, total_pages: 0 },
      } as never);
      vi.mocked(attestationsApi.listIncidents).mockImplementation(((params: Record<string, unknown> = {}) => {
        const page = (params.page as number) ?? 1;
        const pageSize = (params.page_size as number) ?? 5;
        const totalPages = Math.ceil(TOTAL_INCIDENTS / pageSize);
        const items = page > totalPages ? [] : [incidentForPage(page)];
        return Promise.resolve({ data: paginatedIncidents(items, { page, pageSize, totalItems: TOTAL_INCIDENTS, totalPages }) });
      }) as never);
    });

    it('requests first page with default 5 on load (FR-121)', async () => {
      renderAttestations();
      const section = await findSection('Correlated Incidents');
      await within(section).findByText('incident-agent-1');
      const attestationsApi = await importAttestationsApi();
      expect(vi.mocked(attestationsApi.listIncidents)).toHaveBeenCalledWith({ page: 1, page_size: 5, correlation_type: undefined });
    });

    it('offers 5/10/25/50/100 entries per page for incidents, default 5', async () => {
      renderAttestations();
      const section = await findSection('Correlated Incidents');
      await within(section).findByText('incident-agent-1');
      const selector = within(section).getByLabelText('Incident entries per page');
      expect(selector).toHaveValue('5');
      const values = within(selector).getAllByRole('option').map((o) => o.getAttribute('value'));
      expect(values).toEqual(['5', '10', '25', '50', '100']);
    });

    it('shows footer Showing X-Y of Z incidents | Page N of M for first page', async () => {
      renderAttestations();
      expect(await screen.findByText('Showing 1-5 of 200 incidents | Page 1 of 40')).toBeInTheDocument();
    });

    it('fetches next page via Next and updates URL incident_page', async () => {
      renderAttestations();
      const section = await findSection('Correlated Incidents');
      await within(section).findByText('incident-agent-1');
      fireEvent.click(within(section).getByRole('button', { name: 'Next' }));
      expect(await within(section).findByText('incident-agent-2')).toBeInTheDocument();
      expect(screen.getByTestId('location')).toHaveTextContent('incident_page=2');
      const attestationsApi = await importAttestationsApi();
      expect(vi.mocked(attestationsApi.listIncidents)).toHaveBeenLastCalledWith({ page: 2, page_size: 5, correlation_type: undefined });
      fireEvent.click(within(section).getByRole('button', { name: 'Previous' }));
      expect(await within(section).findByText('incident-agent-1')).toBeInTheDocument();
      expect(screen.getByTestId('location')).not.toHaveTextContent('incident_page=');
    });

    it('jumps to First/Last via pagination controls', async () => {
      renderAttestations('/attestations?incident_page=2&incident_page_size=50');
      const section = await findSection('Correlated Incidents');
      await within(section).findByText('incident-agent-2');
      fireEvent.click(within(section).getByRole('button', { name: 'First' }));
      expect(await within(section).findByText('incident-agent-1')).toBeInTheDocument();
      fireEvent.click(within(section).getByRole('button', { name: 'Last' }));
      expect(await within(section).findByText('incident-agent-4')).toBeInTheDocument();
      expect(screen.getByTestId('location')).toHaveTextContent('incident_page=4');
    });

    it('changing page size resets to page 1 and persists', async () => {
      renderAttestations('/attestations?incident_page=2&incident_page_size=10');
      const section = await findSection('Correlated Incidents');
      await within(section).findByText('incident-agent-2');
      fireEvent.change(within(section).getByLabelText('Incident entries per page'), { target: { value: '50' } });
      expect(await within(section).findByText('incident-agent-1')).toBeInTheDocument();
      const attestationsApi = await importAttestationsApi();
      expect(vi.mocked(attestationsApi.listIncidents)).toHaveBeenLastCalledWith({ page: 1, page_size: 50, correlation_type: undefined });
      expect(screen.getByTestId('location')).toHaveTextContent('incident_page_size=50');
      expect(screen.getByTestId('location')).not.toHaveTextContent('incident_page=2');
    });

    it('persists selected incident page size across visits (FR-121)', async () => {
      const first = renderAttestations();
      const section = await findSection('Correlated Incidents');
      await within(section).findByText('incident-agent-1');
      fireEvent.change(within(section).getByLabelText('Incident entries per page'), { target: { value: '50' } });
      const attestationsApi = await importAttestationsApi();
      await waitFor(() => expect(vi.mocked(attestationsApi.listIncidents)).toHaveBeenLastCalledWith({ page: 1, page_size: 50, correlation_type: undefined }));
      first.unmount();
      renderAttestations();
      await waitFor(() => expect(vi.mocked(attestationsApi.listIncidents)).toHaveBeenLastCalledWith({ page: 1, page_size: 50, correlation_type: undefined }));
      const section2 = await findSection('Correlated Incidents');
      expect(within(section2).getByLabelText('Incident entries per page')).toHaveValue('50');
    });

    it('incident_page_size URL takes precedence over persisted', async () => {
      useVisualizationStore.setState({ incidentListPageSize: 50 });
      renderAttestations('/attestations?incident_page_size=10');
      const attestationsApi = await importAttestationsApi();
      await waitFor(() => expect(vi.mocked(attestationsApi.listIncidents)).toHaveBeenCalledWith({ page: 1, page_size: 10, correlation_type: undefined }));
      const section = await findSection('Correlated Incidents');
      expect(within(section).getByLabelText('Incident entries per page')).toHaveValue('10');
    });

    it('filtering by correlation_type resets to page 1 and is server-scoped', async () => {
      renderAttestations('/attestations?incident_page=3&incident_page_size=10');
      const section = await findSection('Correlated Incidents');
      await within(section).findByText('incident-agent-3');
      fireEvent.change(within(section).getByLabelText('Filter by correlation type'), { target: { value: 'PolicyLinked' } });
      const attestationsApi = await importAttestationsApi();
      await waitFor(() => expect(vi.mocked(attestationsApi.listIncidents)).toHaveBeenLastCalledWith({ page: 1, page_size: 10, correlation_type: 'PolicyLinked' }));
      expect(screen.getByTestId('location')).toHaveTextContent('correlation_type=PolicyLinked');
      expect(screen.getByTestId('location')).not.toHaveTextContent('incident_page=3');
    });

    it('restores incident pagination and filter from deep link', async () => {
      renderAttestations('/attestations?incident_page=2&incident_page_size=50&correlation_type=Temporal');
      const section = await findSection('Correlated Incidents');
      await within(section).findByText('incident-agent-2');
      const attestationsApi = await importAttestationsApi();
      expect(vi.mocked(attestationsApi.listIncidents)).toHaveBeenCalledWith({ page: 2, page_size: 50, correlation_type: 'Temporal' });
      expect((within(section).getByLabelText('Filter by correlation type') as HTMLSelectElement).value).toBe('Temporal');
      expect(within(section).getByLabelText('Incident entries per page')).toHaveValue('50');
    });

    it('keeps failures and incidents pagers independent', async () => {
      renderAttestations('/attestations?page=2&page_size=10&incident_page=3&incident_page_size=25&correlation_type=Causal');
      const section = await findSection('Correlated Incidents');
      await within(section).findByText('incident-agent-3');
      const attestationsApi = await importAttestationsApi();
      expect(vi.mocked(attestationsApi.failures)).toHaveBeenCalledWith('24h', expect.objectContaining({ page: 2, page_size: 10 }));
      expect(vi.mocked(attestationsApi.listIncidents)).toHaveBeenCalledWith({ page: 3, page_size: 25, correlation_type: 'Causal' });
      expect(screen.getByTestId('location')).toHaveTextContent('page=2');
      expect(screen.getByTestId('location')).toHaveTextContent('incident_page=3');
    });

    it('hides pagination and shows empty placeholder when no incidents', async () => {
      const attestationsApi = await importAttestationsApi();
      vi.mocked(attestationsApi.listIncidents).mockResolvedValueOnce({ data: paginatedIncidents([], { totalItems: 0, totalPages: 0 }) } as never);
      renderAttestations();
      const section = await findSection('Correlated Incidents');
      expect(await within(section).findByText('No incidents recorded')).toBeInTheDocument();
      expect(within(section).queryByRole('button', { name: 'Next' })).not.toBeInTheDocument();
      expect(within(section).queryByRole('button', { name: 'Previous' })).not.toBeInTheDocument();
    });

    it('moves to last valid page when incident_page beyond end', async () => {
      const attestationsApi = await importAttestationsApi();
      vi.mocked(attestationsApi.listIncidents).mockResolvedValueOnce({ data: paginatedIncidents([], { page: 9, pageSize: 5, totalItems: 20, totalPages: 4 }) } as never);
      renderAttestations('/attestations?incident_page=9');
      const section = await findSection('Correlated Incidents');
      expect(await within(section).findByText('incident-agent-4')).toBeInTheDocument();
      expect(screen.getByTestId('location')).toHaveTextContent('incident_page=4');
      expect(vi.mocked(attestationsApi.listIncidents)).toHaveBeenLastCalledWith({ page: 4, page_size: 5, correlation_type: undefined });
    });

    it('renders incident severity and correlation type badges', async () => {
      const attestationsApi = await importAttestationsApi();
      vi.mocked(attestationsApi.listIncidents).mockResolvedValueOnce({ data: paginatedIncidents([{
        id: 'inc-1', correlation_type: 'PolicyLinked', severity: 'Critical', affected_agents: ['a1'], failure_type: 'policy_violation', created_at: '2025-01-01T00:00:00Z', updated_at: '2025-01-01T00:00:00Z', failure_count: 1, status: 'open',
      } as Incident]) } as never);
      renderAttestations();
      const section = await findSection('Correlated Incidents');
      expect(await within(section).findByText('Critical')).toBeInTheDocument();
      expect(within(section).getByText(/1 agent/)).toBeInTheDocument();
      expect(within(section).getByText(/1 event/)).toBeInTheDocument();
    });
  });
});
