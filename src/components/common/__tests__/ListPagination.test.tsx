import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { ListPagination } from '../ListPagination';

function renderPagination(overrides: Partial<React.ComponentProps<typeof ListPagination>> = {}) {
  const props: React.ComponentProps<typeof ListPagination> = {
    page: 2,
    pageSize: 25,
    totalItems: 500,
    totalPages: 20,
    onPageChange: vi.fn(),
    itemLabel: 'failures',
    ...overrides,
  };
  render(<ListPagination {...props} />);
  return props;
}

describe('ListPagination', () => {
  it('renders the summary text from the pagination metadata', () => {
    renderPagination({ page: 2, pageSize: 50, totalItems: 500, totalPages: 10 });
    expect(screen.getByText('Showing 51-100 of 500 failures | Page 2 of 10')).toBeInTheDocument();
  });

  it('clamps the visible range to the total on the last page', () => {
    renderPagination({ page: 3, pageSize: 25, totalItems: 60, totalPages: 3 });
    expect(screen.getByText('Showing 51-60 of 60 failures | Page 3 of 3')).toBeInTheDocument();
  });

  it('enables all navigation on a middle page', () => {
    renderPagination();
    expect(screen.getByRole('button', { name: 'First' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Previous' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Next' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Last' })).toBeEnabled();
  });

  it('disables First and Previous on the first page', () => {
    renderPagination({ page: 1 });
    expect(screen.getByRole('button', { name: 'First' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Previous' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Next' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Last' })).toBeEnabled();
  });

  it('disables Next and Last on the last page', () => {
    renderPagination({ page: 20 });
    expect(screen.getByRole('button', { name: 'Next' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Last' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'First' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Previous' })).toBeEnabled();
  });

  it('navigates through the page-change callback', () => {
    const onPageChange = vi.fn();
    renderPagination({ page: 2, totalPages: 3, onPageChange });
    fireEvent.click(screen.getByRole('button', { name: 'First' }));
    fireEvent.click(screen.getByRole('button', { name: 'Previous' }));
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    fireEvent.click(screen.getByRole('button', { name: 'Last' }));
    expect(onPageChange).toHaveBeenNthCalledWith(1, 1);
    expect(onPageChange).toHaveBeenNthCalledWith(2, 1);
    expect(onPageChange).toHaveBeenNthCalledWith(3, 3);
    expect(onPageChange).toHaveBeenNthCalledWith(4, 3);
  });

  it('renders nothing for an empty result set', () => {
    const { container } = render(
      <ListPagination page={1} pageSize={25} totalItems={0} totalPages={0} onPageChange={() => {}} />,
    );
    expect(container.querySelector('button')).toBeNull();
  });
});
