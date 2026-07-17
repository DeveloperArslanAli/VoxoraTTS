/**
 * CharTokenCounter Component Tests
 *
 * Sprint: S2.09 — TTS Generation UI
 */

import { render, screen, act } from '@testing-library/react';
import { describe, expect, it, vi, beforeEach } from 'vitest';

// Mock calculateTokenCost
vi.mock('@/lib/services/token-service', () => ({
  calculateTokenCost: vi.fn((text: string) => ({
    tokens: Math.ceil(text.length / 4),
    characterCount: text.length,
    isValid: text.length > 0 && text.length <= 10_000,
    validationError: null,
  })),
}));

vi.mock('@/config/constants', () => ({
  TOKEN_MAX_TEXT_LENGTH: 10_000,
}));

import { CharTokenCounter } from '@/components/features/generate/char-token-counter';

beforeEach(() => {
  vi.useFakeTimers();
});

describe('CharTokenCounter', () => {
  it('renders 0 / 10,000 for empty text', () => {
    render(<CharTokenCounter text="" />);
    expect(screen.getByText(/0 \/ 10,000/)).toBeInTheDocument();
  });

  it('does not show token estimate for empty text', () => {
    render(<CharTokenCounter text="" />);
    expect(screen.queryByText(/tokens/)).toBeNull();
  });

  it('shows character count after debounce', () => {
    render(<CharTokenCounter text="Hello" />);
    act(() => {
      vi.advanceTimersByTime(200); // past 100ms debounce
    });
    expect(screen.getByText(/5 \/ 10,000/)).toBeInTheDocument();
  });

  it('shows token estimate for non-empty text after debounce', () => {
    // "Hello" = 5 chars → ceil(5/4) = 2 tokens
    render(<CharTokenCounter text="Hello" />);
    act(() => {
      vi.advanceTimersByTime(200);
    });
    expect(screen.getByText(/~2 tokens/)).toBeInTheDocument();
  });

  it('applies green color class when usage < 50%', () => {
    // 100 chars out of 10,000 = 1%
    render(<CharTokenCounter text={'a'.repeat(100)} />);
    act(() => {
      vi.advanceTimersByTime(200);
    });
    const charSpan = screen.getByText(/100 \/ 10,000/);
    expect(charSpan.className).toContain('text-success');
  });

  it('applies yellow color class when usage >= 50%', () => {
    // 5000 chars out of 10,000 = 50%
    render(<CharTokenCounter text={'a'.repeat(5000)} />);
    act(() => {
      vi.advanceTimersByTime(200);
    });
    const charSpan = screen.getByText(/5,000 \/ 10,000/);
    expect(charSpan.className).toContain('text-warning');
  });

  it('applies red color class when usage > 90%', () => {
    // 9500 chars out of 10,000 = 95%
    render(<CharTokenCounter text={'a'.repeat(9500)} />);
    act(() => {
      vi.advanceTimersByTime(200);
    });
    const charSpan = screen.getByText(/9,500 \/ 10,000/);
    expect(charSpan.className).toContain('text-error');
  });

  it('respects custom maxChars prop', () => {
    render(<CharTokenCounter text="Hi" maxChars={1000} />);
    act(() => {
      vi.advanceTimersByTime(200);
    });
    expect(screen.getByText(/2 \/ 1,000/)).toBeInTheDocument();
  });

  it('has aria-live for accessibility', () => {
    const { container } = render(<CharTokenCounter text="Test" />);
    expect(container.firstChild).toHaveAttribute('aria-live', 'polite');
  });

  it('applies custom className', () => {
    const { container } = render(<CharTokenCounter text="" className="my-custom" />);
    expect(container.firstChild).toHaveClass('my-custom');
  });
});
