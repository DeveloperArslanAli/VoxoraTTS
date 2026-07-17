/**
 * TokenBalanceBadge Component Tests
 *
 * Sprint: S2.03 — Token UI & Balance
 */

import { render, screen, fireEvent } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

// Mock next/navigation
const mockPush = vi.fn();
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: mockPush }),
}));

import { TokenBalanceBadge } from '@/components/features/token/token-balance-badge';

describe('TokenBalanceBadge', () => {
  beforeEach(() => {
    mockPush.mockClear();
  });

  it('renders formatted balance', () => {
    render(<TokenBalanceBadge balance={8500} />);
    expect(screen.getByText('8,500')).toBeInTheDocument();
  });

  it('renders as a button', () => {
    render(<TokenBalanceBadge balance={100} />);
    expect(screen.getByRole('button')).toBeInTheDocument();
  });

  it('navigates to /tokens on click', () => {
    render(<TokenBalanceBadge balance={100} />);
    fireEvent.click(screen.getByRole('button'));
    expect(mockPush).toHaveBeenCalledWith('/tokens');
  });

  it('has accessible label', () => {
    render(<TokenBalanceBadge balance={5000} limit={10000} />);
    const button = screen.getByRole('button');
    expect(button).toHaveAttribute('aria-label');
    expect(button.getAttribute('aria-label')).toContain('5,000');
  });

  // Color tiers
  it('uses green style when balance > 50% of limit', () => {
    const { container } = render(<TokenBalanceBadge balance={6000} limit={10000} />);
    const button = container.querySelector('button');
    expect(button?.className).toContain('text-success');
  });

  it('uses yellow style when balance between 10-50%', () => {
    const { container } = render(<TokenBalanceBadge balance={3000} limit={10000} />);
    const button = container.querySelector('button');
    expect(button?.className).toContain('text-warning');
  });

  it('uses red style when balance < 10%', () => {
    const { container } = render(<TokenBalanceBadge balance={500} limit={10000} />);
    const button = container.querySelector('button');
    expect(button?.className).toContain('text-error');
  });

  it('uses green for positive balance when no limit provided', () => {
    const { container } = render(<TokenBalanceBadge balance={1000} />);
    const button = container.querySelector('button');
    expect(button?.className).toContain('text-success');
  });

  it('uses red for zero balance when no limit provided', () => {
    const { container } = render(<TokenBalanceBadge balance={0} />);
    const button = container.querySelector('button');
    expect(button?.className).toContain('text-error');
  });
});
