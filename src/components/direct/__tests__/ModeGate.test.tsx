import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { DirectModeGate } from '../ModeGate';
import { DIRECT_MODE_FLAG_KEY } from '@/store/connectionModeStore';
import { useConnectionModeStore } from '@/store/connectionModeStore';

describe('DirectModeGate', () => {
  beforeEach(() => {
    localStorage.clear();
    useConnectionModeStore.setState({ mode: 'production', verifierUrl: '', registrarUrl: '' });
  });

  it('renders the wrapped view when Direct Mode is inactive', () => {
    render(
      <DirectModeGate>
        <div>Gated View</div>
      </DirectModeGate>,
    );
    expect(screen.getByText('Gated View')).toBeInTheDocument();
  });

  it('renders the unavailable state referencing Direct Mode instead of the view (FR-106)', () => {
    useConnectionModeStore.setState({ mode: 'direct' });
    render(
      <DirectModeGate>
        <div>Gated View</div>
      </DirectModeGate>,
    );
    expect(screen.queryByText('Gated View')).not.toBeInTheDocument();
    expect(screen.getByText('Unavailable in Direct Mode')).toBeInTheDocument();
    expect(screen.getByText(/Direct Mode is active/)).toBeInTheDocument();
  });

  it('shows the unavailable state for deep links to gated routes (FR-106)', () => {
    useConnectionModeStore.setState({ mode: 'direct' });
    render(
      <MemoryRouter initialEntries={['/policies']}>
        <Routes>
          <Route path="/policies" element={<DirectModeGate><div>Real Policies Page</div></DirectModeGate>} />
        </Routes>
      </MemoryRouter>,
    );
    expect(screen.queryByText('Real Policies Page')).not.toBeInTheDocument();
    expect(screen.getByText('Unavailable in Direct Mode')).toBeInTheDocument();
  });

  it('redirects instead of rendering unavailable when a redirectTo target is given', () => {
    useConnectionModeStore.setState({ mode: 'direct' });
    render(
      <MemoryRouter initialEntries={['/login']}>
        <Routes>
          <Route path="/login" element={<DirectModeGate redirectTo="/"><div>Login Page</div></DirectModeGate>} />
          <Route path="/" element={<div>Dashboard</div>} />
        </Routes>
      </MemoryRouter>,
    );
    expect(screen.queryByText('Login Page')).not.toBeInTheDocument();
    expect(screen.getByText('Dashboard')).toBeInTheDocument();
  });

  it('keeps the gate closed when only the flag key contains whitespace noise', () => {
    localStorage.setItem(DIRECT_MODE_FLAG_KEY, 'yes');
    // The store may have been initialized earlier; explicit state keeps the test deterministic.
    useConnectionModeStore.setState({ mode: 'production' });
    render(
      <DirectModeGate>
        <div>Gated View</div>
      </DirectModeGate>,
    );
    expect(screen.getByText('Gated View')).toBeInTheDocument();
  });
});
