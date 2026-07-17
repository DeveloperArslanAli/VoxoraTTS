/**
 * TokenCostPreview Component Tests
 *
 * Sprint: S2.03 — Token UI & Balance
 */

import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { TokenCostPreview } from '@/components/features/token/token-cost-preview';

describe('TokenCostPreview', () => {
  it('renders nothing for empty text', () => {
    const { container } = render(<TokenCostPreview text="" />);
    expect(container.firstChild).toBeNull();
  });

  it('renders nothing for whitespace-only text', () => {
    const { container } = render(<TokenCostPreview text="   " />);
    expect(container.firstChild).toBeNull();
  });

  it('shows estimated tokens for valid text', () => {
    // "Hello World" = 11 chars → ceil(11/4) = 3 tokens
    render(<TokenCostPreview text="Hello World" />);
    expect(screen.getByText(/~3 tokens/)).toBeInTheDocument();
  });

  it('shows character count alongside token estimate', () => {
    render(<TokenCostPreview text="Hello World" />);
    expect(screen.getByText(/11 chars/)).toBeInTheDocument();
  });

  it('shows insufficient balance warning when cost > balance', () => {
    // 100 chars → ceil(100/4) = 25 tokens, but only 10 available
    const text = 'a'.repeat(100);
    render(<TokenCostPreview text={text} availableBalance={10} />);
    expect(screen.getByText(/Insufficient balance/)).toBeInTheDocument();
  });

  it('does NOT show insufficient warning when balance is sufficient', () => {
    const text = 'Hello'; // 5 chars → 2 tokens
    render(<TokenCostPreview text={text} availableBalance={100} />);
    expect(screen.queryByText(/Insufficient balance/)).toBeNull();
  });

  it('has aria-live for screen reader announcements', () => {
    const { container } = render(<TokenCostPreview text="Hello" />);
    expect(container.firstChild).toHaveAttribute('aria-live', 'polite');
  });
});
