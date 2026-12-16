import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ToastProvider } from '@/components/notifications/ToastProvider';
import { policiesApi } from '@/api/policies';
import type { PolicyChange } from '@/types';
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
    create: vi.fn().mockResolvedValue({ data: {} }),
    update: vi.fn().mockResolvedValue({ data: {} }),
    approveChange: vi.fn().mockResolvedValue({ data: {} }),
  },
}));

const mockedApi = vi.mocked(policiesApi);

let mockRole = 'admin';
vi.mock('@/hooks/useAuth', () => ({
  useAuth: () => ({
    canWrite: () => mockRole === 'operator' || mockRole === 'admin',
    isAdmin: () => mockRole === 'admin',
  }),
}));

function renderWithProviders(ui: React.ReactElement) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>
        <ToastProvider>{ui}</ToastProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

function stagedChange(overrides: Partial<PolicyChange> = {}): PolicyChange {
  return {
    id: 'chg-9',
    policy_id: 'pol-1',
    drafter: 'admin',
    approver: null,
    status: 'pending_approval',
    previous_version: 1,
    proposed_version: 2,
    submitted_at: '2026-12-16T10:00:00Z',
    expires_at: '2026-12-16T10:00:00Z',
    approved_at: null,
    staged_content: 'allowlist v2',
    ...overrides,
  };
}

beforeEach(() => {
  mockRole = 'admin';
  mockedApi.create.mockResolvedValue({ data: {} } as never);
  mockedApi.update.mockResolvedValue({ data: stagedChange() } as never);
  mockedApi.approveChange.mockResolvedValue({ data: stagedChange({ status: 'approved' }) } as never);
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

  it('opens the create modal when New Policy is clicked by an admin', async () => {
    renderWithProviders(<Policies />);
    await screen.findByText('IMA Default');
    fireEvent.click(screen.getByRole('button', { name: 'New Policy' }));
    expect(screen.getByRole('dialog', { name: 'New Policy' })).toBeInTheDocument();
  });

  it('opens the import modal focused on file upload when Import is clicked', async () => {
    renderWithProviders(<Policies />);
    await screen.findByText('IMA Default');
    fireEvent.click(screen.getByRole('button', { name: 'Import' }));
    expect(screen.getByRole('dialog', { name: 'Import Policy' })).toBeInTheDocument();
    expect(screen.getByLabelText('Policy content file')).toHaveFocus();
  });

  it('populates the content field from a picked import file', async () => {
    renderWithProviders(<Policies />);
    await screen.findByText('IMA Default');
    fireEvent.click(screen.getByRole('button', { name: 'Import' }));
    fireEvent.change(screen.getByLabelText('Policy content file'), {
      target: { files: [new File(['allowlist from file'], 'policy.txt', { type: 'text/plain' })] },
    });
    await waitFor(() => {
      expect(screen.getByLabelText('Content *')).toHaveValue('allowlist from file');
    });
  });

  it('creates a policy on submit and shows a success toast', async () => {
    mockedApi.create.mockResolvedValue({
      data: { id: 'pol-9', name: 'My Policy', kind: 'ima' },
    } as never);
    renderWithProviders(<Policies />);
    await screen.findByText('IMA Default');
    fireEvent.click(screen.getByRole('button', { name: 'New Policy' }));
    fireEvent.change(screen.getByLabelText('Name *'), { target: { value: 'My Policy' } });
    fireEvent.change(screen.getByLabelText('Content *'), { target: { value: 'allowlist' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create Policy' }));
    await waitFor(() => {
      expect(mockedApi.create).toHaveBeenCalledWith({
        name: 'My Policy',
        kind: 'ima',
        content: 'allowlist',
      });
    });
    expect(await screen.findByText('Policy created')).toBeInTheDocument();
    expect(screen.queryByRole('dialog', { name: 'New Policy' })).not.toBeInTheDocument();
  });

  it('shows an error toast with the backend message when create fails', async () => {
    mockedApi.create.mockRejectedValue({
      response: { data: { error: { code: 'BAD_REQUEST', message: 'policy name must not be empty' } } },
    });
    renderWithProviders(<Policies />);
    await screen.findByText('IMA Default');
    fireEvent.click(screen.getByRole('button', { name: 'New Policy' }));
    fireEvent.change(screen.getByLabelText('Name *'), { target: { value: 'My Policy' } });
    fireEvent.change(screen.getByLabelText('Content *'), { target: { value: 'allowlist' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create Policy' }));
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('policy name must not be empty');
    expect(screen.getByRole('dialog', { name: 'New Policy' })).toBeInTheDocument();
  });

  it('stages an edit and approves the returned change', async () => {
    renderWithProviders(<Policies />);
    await screen.findByText('IMA Default');
    fireEvent.click(screen.getByRole('button', { name: 'Edit policy IMA Default' }));
    fireEvent.change(screen.getByLabelText('Content * (version 1)'), {
      target: { value: 'allowlist v2' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Submit Change' }));
    expect(await screen.findByText('Approve policy change')).toBeInTheDocument();
    expect(mockedApi.update).toHaveBeenCalledWith('pol-1', { content: 'allowlist v2' });

    fireEvent.click(screen.getByRole('button', { name: 'Approve & apply' }));
    await waitFor(() => {
      expect(mockedApi.approveChange).toHaveBeenCalledWith('chg-9');
    });
    expect(await screen.findByText('Change applied')).toBeInTheDocument();
  });

  it('keeps the change pending when approval is deferred', async () => {
    renderWithProviders(<Policies />);
    await screen.findByText('IMA Default');
    fireEvent.click(screen.getByRole('button', { name: 'Edit policy IMA Default' }));
    fireEvent.change(screen.getByLabelText('Content * (version 1)'), {
      target: { value: 'allowlist v2' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Submit Change' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Keep pending' }));
    expect(mockedApi.approveChange).not.toHaveBeenCalled();
    expect(await screen.findByText('Change staged')).toBeInTheDocument();
  });

  it('shows an error toast when staging the change fails', async () => {
    mockedApi.update.mockRejectedValue({
      response: { data: { error: { code: 'NOT_FOUND', message: 'policy not found' } } },
    });
    renderWithProviders(<Policies />);
    await screen.findByText('IMA Default');
    fireEvent.click(screen.getByRole('button', { name: 'Edit policy IMA Default' }));
    fireEvent.change(screen.getByLabelText('Content * (version 1)'), {
      target: { value: 'allowlist v2' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Submit Change' }));
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('policy not found');
  });

  it('hides write buttons and row actions for operators', async () => {
    mockRole = 'operator';
    renderWithProviders(<Policies />);
    await screen.findByText('IMA Default');
    expect(screen.queryByRole('button', { name: 'New Policy' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Import' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Edit policy IMA Default' })).not.toBeInTheDocument();
  });

  it('hides write buttons and row actions for viewers', async () => {
    mockRole = 'viewer';
    renderWithProviders(<Policies />);
    await screen.findByText('IMA Default');
    expect(screen.queryByRole('button', { name: 'New Policy' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Import' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Edit policy IMA Default' })).not.toBeInTheDocument();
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

  it('renders an error state when the policy list cannot be loaded', async () => {
    mockedApi.list.mockRejectedValueOnce({
      response: { data: { error: { code: 'INTERNAL', message: 'backend unavailable' } } },
    });
    renderWithProviders(<Policies />);
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('backend unavailable');
  });

  it('deduplicates policies with the same id', async () => {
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
    mockedApi.list.mockResolvedValueOnce({
      data: [duplicated, duplicated],
    } as never);
    renderWithProviders(<Policies />);
    const items = await screen.findAllByText('DupPolicy');
    expect(items).toHaveLength(1);
  });
});
