import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Policies } from '../Policies';

vi.mock('@/api/policies', () => ({
  policiesApi: {
    list: vi.fn().mockResolvedValue({
      data: [
        {
          id: 'pol-1',
          name: 'IMA Default',
          kind: 'ima',
          version: 1,
          checksum: 'abcdef1234567890abcdef',
          entry_count: 12,
          assigned_agents: 3,
          created_at: '2025-01-10T00:00:00Z',
          updated_at: '2025-01-10T00:00:00Z',
          updated_by: 'system',
          content: null,
        },
        {
          id: 'pol-2',
          name: 'Boot Policy',
          kind: 'measured_boot',
          version: 1,
          checksum: '',
          entry_count: 0,
          assigned_agents: 0,
          created_at: '2025-01-12T00:00:00Z',
          updated_at: '2025-01-12T00:00:00Z',
          updated_by: 'system',
          content: null,
        },
      ],
    }),
  },
}));

let mockRole = 'operator';
vi.mock('@/hooks/useAuth', () => ({
  useAuth: () => ({
    canWrite: () => mockRole === 'operator' || mockRole === 'admin',
  }),
}));

function renderWithProviders(ui: React.ReactElement) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>{ui}</MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  mockRole = 'operator';
});

describe('Policies', () => {
  it('renders page title and subtitle', () => {
    renderWithProviders(<Policies />);
    expect(screen.getByText('Policies')).toBeInTheDocument();
    expect(screen.getByText(/View IMA and Measured Boot/)).toBeInTheDocument();
  });

  it('renders policy list', async () => {
    renderWithProviders(<Policies />);
    expect(await screen.findByText('IMA Default')).toBeInTheDocument();
    expect(screen.getByText('Boot Policy')).toBeInTheDocument();
  });

  it('renders kind labels correctly', async () => {
    renderWithProviders(<Policies />);
    expect(await screen.findByText('IMA')).toBeInTheDocument();
    expect(screen.getByText('Measured Boot')).toBeInTheDocument();
  });

  it('renders truncated checksum', async () => {
    renderWithProviders(<Policies />);
    expect(await screen.findByText('abcdef123456...')).toBeInTheDocument();
  });

  it('shows New Policy and Import buttons for operators', async () => {
    renderWithProviders(<Policies />);
    await screen.findByText('IMA Default');
    expect(screen.getByText('New Policy')).toBeInTheDocument();
    expect(screen.getByText('Import')).toBeInTheDocument();
  });

  it('hides write buttons for viewers', async () => {
    mockRole = 'viewer';
    renderWithProviders(<Policies />);
    await screen.findByText('IMA Default');
    expect(screen.queryByText('New Policy')).not.toBeInTheDocument();
    expect(screen.queryByText('Import')).not.toBeInTheDocument();
  });

  it('renders search input', () => {
    renderWithProviders(<Policies />);
    expect(screen.getByRole('searchbox', { name: /search policies/i })).toBeInTheDocument();
  });

  it('filters policies by name', async () => {
    renderWithProviders(<Policies />);
    await screen.findByText('IMA Default');
    fireEvent.change(screen.getByRole('searchbox', { name: /search policies/i }), {
      target: { value: 'boot' },
    });
    expect(screen.queryByText('IMA Default')).not.toBeInTheDocument();
    expect(screen.getByText('Boot Policy')).toBeInTheDocument();
  });

  it('does not render the unsupported approval workflow', () => {
    renderWithProviders(<Policies />);
    expect(screen.queryByText('Policy Approval Workflow')).not.toBeInTheDocument();
    expect(screen.queryByText('Pending Approval')).not.toBeInTheDocument();
  });

  it('deduplicates policies with the same id', async () => {
    const { policiesApi } = await import('@/api/policies');
    const duplicated = {
      id: 'dup-1',
      name: 'DupPolicy',
      kind: 'ima',
      version: 1,
      checksum: '',
      entry_count: 0,
      assigned_agents: 0,
      created_at: '',
      updated_at: '',
      updated_by: 'system',
      content: null,
    };
    vi.mocked(policiesApi.list).mockResolvedValueOnce({
      data: [duplicated, duplicated],
    } as never);
    renderWithProviders(<Policies />);
    const items = await screen.findAllByText('DupPolicy');
    expect(items).toHaveLength(1);
  });
});
