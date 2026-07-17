/**
 * GenerationProgress Component Tests
 *
 * Sprint: S2.09 — TTS Generation UI
 */

import { render, screen, act } from '@testing-library/react';
import { describe, expect, it, vi, beforeEach } from 'vitest';

// ---------------------------------------------------------------------------
// Mocks
// ---------------------------------------------------------------------------

const mockUseJobSubscription = vi.fn();

vi.mock('@/hooks/use-job-subscription', () => ({
  useJobSubscription: (...args: unknown[]) => mockUseJobSubscription(...args),
}));

vi.mock('@/config/constants', () => ({
  JOB_POLL_INTERVAL_MS: 3_000,
  JOB_TIMEOUT_MS: 300_000,
}));

const mockFetch = vi.fn();
global.fetch = mockFetch;

import { GenerationProgress } from '@/components/features/generate/generation-progress';

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers();

  // Default: no Realtime state yet
  mockUseJobSubscription.mockReturnValue({
    status: null,
    audioUrl: null,
    audioDurationSeconds: null,
    error: null,
  });

  mockFetch.mockResolvedValue({
    ok: true,
    json: async () => ({ success: true, data: { status: 'pending' } }),
  });
});

describe('GenerationProgress', () => {
  it('renders with submitting state initially', () => {
    render(<GenerationProgress jobId="job-001" />);
    expect(screen.getByText('Submitting…')).toBeInTheDocument();
  });

  it('has role=status for a11y', () => {
    render(<GenerationProgress jobId="job-001" />);
    expect(screen.getByRole('status')).toBeInTheDocument();
  });

  it('has aria-live=polite', () => {
    const { container } = render(<GenerationProgress jobId="job-001" />);
    const statusEl = container.querySelector('[role="status"]');
    expect(statusEl).toHaveAttribute('aria-live', 'polite');
  });

  it('renders progress bar', () => {
    render(<GenerationProgress jobId="job-001" />);
    expect(screen.getByRole('progressbar')).toBeInTheDocument();
  });

  it('subscribes to jobId via useJobSubscription', () => {
    render(<GenerationProgress jobId="job-42" />);
    expect(mockUseJobSubscription).toHaveBeenCalledWith('job-42');
  });

  it('transitions to pending when Realtime reports pending', () => {
    mockUseJobSubscription.mockReturnValue({
      status: 'pending',
      audioUrl: null,
      audioDurationSeconds: null,
      error: null,
    });

    render(<GenerationProgress jobId="job-001" />);
    expect(screen.getByText(/Queued/)).toBeInTheDocument();
  });

  it('transitions to processing when Realtime reports processing', () => {
    mockUseJobSubscription.mockReturnValue({
      status: 'processing',
      audioUrl: null,
      audioDurationSeconds: null,
      error: null,
    });

    render(<GenerationProgress jobId="job-001" />);
    expect(screen.getByText('Generating audio…')).toBeInTheDocument();
  });

  it('calls onComplete when Realtime reports completed', () => {
    const onComplete = vi.fn();

    mockUseJobSubscription.mockReturnValue({
      status: 'completed',
      audioUrl: 'https://cdn.example.com/audio.mp3',
      audioDurationSeconds: 5.2,
      error: null,
    });

    render(<GenerationProgress jobId="job-001" onComplete={onComplete} />);

    expect(screen.getByText('Generation complete!')).toBeInTheDocument();
    expect(onComplete).toHaveBeenCalledWith('https://cdn.example.com/audio.mp3', 5.2);
  });

  it('calls onFailed when Realtime reports failed', () => {
    const onFailed = vi.fn();

    mockUseJobSubscription.mockReturnValue({
      status: 'failed',
      audioUrl: null,
      audioDurationSeconds: null,
      error: 'Provider error',
    });

    render(<GenerationProgress jobId="job-001" onFailed={onFailed} />);

    expect(screen.getByText('Generation failed')).toBeInTheDocument();
    expect(onFailed).toHaveBeenCalledWith('Provider error');
  });

  it('calls onFailed when Realtime reports timeout', () => {
    const onFailed = vi.fn();

    mockUseJobSubscription.mockReturnValue({
      status: 'timeout',
      audioUrl: null,
      audioDurationSeconds: null,
      error: 'Job timed out',
    });

    render(<GenerationProgress jobId="job-001" onFailed={onFailed} />);

    expect(onFailed).toHaveBeenCalledWith('Job timed out');
  });

  it('starts HTTP polling as fallback', async () => {
    render(<GenerationProgress jobId="job-001" />);

    // Initial poll after 1s delay
    await act(async () => {
      vi.advanceTimersByTime(1_100);
    });

    expect(mockFetch).toHaveBeenCalledWith('/api/tts/jobs/job-001');
  });

  it('updates state from poll when Realtime has not responded', async () => {
    mockFetch.mockResolvedValue({
      ok: true,
      json: async () => ({
        success: true,
        data: { status: 'processing' },
      }),
    });

    render(<GenerationProgress jobId="job-001" />);

    await act(async () => {
      vi.advanceTimersByTime(1_100);
    });

    expect(screen.getByText('Generating audio…')).toBeInTheDocument();
  });

  it('calls onComplete from poll when job completes', async () => {
    const onComplete = vi.fn();

    mockFetch.mockResolvedValue({
      ok: true,
      json: async () => ({
        success: true,
        data: {
          status: 'completed',
          audio_url: 'https://cdn.example.com/poll-audio.mp3',
          audio_duration_seconds: 3.5,
        },
      }),
    });

    render(<GenerationProgress jobId="job-001" onComplete={onComplete} />);

    await act(async () => {
      vi.advanceTimersByTime(1_100);
    });

    expect(onComplete).toHaveBeenCalledWith('https://cdn.example.com/poll-audio.mp3', 3.5);
  });

  it('fires global timeout after JOB_TIMEOUT_MS', async () => {
    const onFailed = vi.fn();

    // Prevent polls from overwriting state after timeout fires
    mockFetch.mockResolvedValue({ ok: false });

    render(<GenerationProgress jobId="job-001" onFailed={onFailed} />);

    await act(async () => {
      vi.advanceTimersByTime(300_001);
    });

    // Flush pending microtasks (React effects)
    await act(async () => {
      await Promise.resolve();
    });

    expect(onFailed).toHaveBeenCalledWith('Generation timed out. Please try again.');
    expect(screen.getByText('Generation failed')).toBeInTheDocument();
  });

  it('shows Cancel button when onCancel is provided', () => {
    const onCancel = vi.fn();
    render(<GenerationProgress jobId="job-001" onCancel={onCancel} />);
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeInTheDocument();
  });

  it('does not show Cancel button when onCancel is not provided', () => {
    render(<GenerationProgress jobId="job-001" />);
    expect(screen.queryByRole('button', { name: 'Cancel' })).toBeNull();
  });

  it('shows error message when job fails', () => {
    mockUseJobSubscription.mockReturnValue({
      status: 'failed',
      audioUrl: null,
      audioDurationSeconds: null,
      error: 'Provider returned 500',
    });

    render(<GenerationProgress jobId="job-001" onFailed={vi.fn()} />);
    expect(screen.getByText('Provider returned 500')).toBeInTheDocument();
  });

  it('applies custom className', () => {
    const { container } = render(<GenerationProgress jobId="job-001" className="my-cls" />);
    expect(container.firstChild).toHaveClass('my-cls');
  });
});
