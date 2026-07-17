/**
 * ProgressBar Component Tests
 *
 * Sprint: S2.03 — Token UI & Balance
 */

import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { ProgressBar } from '@/components/ui/progress-bar';

describe('ProgressBar', () => {
  it('renders with correct aria attributes', () => {
    render(<ProgressBar value={50} max={100} />);
    const bar = screen.getByRole('progressbar');
    expect(bar).toHaveAttribute('aria-valuenow', '50');
    expect(bar).toHaveAttribute('aria-valuemin', '0');
    expect(bar).toHaveAttribute('aria-valuemax', '100');
  });

  it('caps at 100% when value > max', () => {
    render(<ProgressBar value={200} max={100} />);
    const bar = screen.getByRole('progressbar');
    expect(bar).toHaveAttribute('aria-valuenow', '100');
  });

  it('floors at 0% when value is negative', () => {
    render(<ProgressBar value={-10} max={100} />);
    const bar = screen.getByRole('progressbar');
    expect(bar).toHaveAttribute('aria-valuenow', '0');
  });

  it('shows 0% when max is 0 (avoid division by zero)', () => {
    render(<ProgressBar value={50} max={0} />);
    const bar = screen.getByRole('progressbar');
    expect(bar).toHaveAttribute('aria-valuenow', '0');
  });

  it('applies custom label', () => {
    render(<ProgressBar value={30} label="Token usage" />);
    const bar = screen.getByRole('progressbar');
    expect(bar).toHaveAttribute('aria-label', 'Token usage');
  });

  it('uses default label when none provided', () => {
    render(<ProgressBar value={75} max={100} />);
    const bar = screen.getByRole('progressbar');
    expect(bar).toHaveAttribute('aria-label', '75% complete');
  });

  it('shows label text when showLabel=true and percentage >= 10', () => {
    const { container } = render(<ProgressBar value={30} max={100} showLabel />);
    const labelSpan = container.querySelector('span');
    expect(labelSpan).toHaveTextContent('30%');
  });

  it('hides label text when percentage < 10 even if showLabel=true', () => {
    const { container } = render(<ProgressBar value={5} max={100} showLabel />);
    const labelSpan = container.querySelector('span');
    expect(labelSpan).toBeNull();
  });

  // Auto-variant thresholds
  it('auto-variant: success when < 70%', () => {
    const { container } = render(<ProgressBar value={50} max={100} variant="auto" />);
    const fill = container.querySelector('[role="progressbar"] > div');
    expect(fill?.className).toContain('bg-success');
  });

  it('auto-variant: warning when 70-89%', () => {
    const { container } = render(<ProgressBar value={75} max={100} variant="auto" />);
    const fill = container.querySelector('[role="progressbar"] > div');
    expect(fill?.className).toContain('bg-warning');
  });

  it('auto-variant: error when >= 90%', () => {
    const { container } = render(<ProgressBar value={95} max={100} variant="auto" />);
    const fill = container.querySelector('[role="progressbar"] > div');
    expect(fill?.className).toContain('bg-error');
  });
});
