/**
 * DownloadButton Component Tests
 *
 * Sprint: S2.09 — TTS Generation UI
 */

import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, expect, it, vi, beforeEach } from 'vitest';

import { DownloadButton } from '@/components/features/generate/download-button';

// ---------------------------------------------------------------------------
// Mock fetch
// ---------------------------------------------------------------------------

const mockFetch = vi.fn();
global.fetch = mockFetch;

beforeEach(() => {
  vi.clearAllMocks();
});

describe('DownloadButton', () => {
  it('renders Download button text', () => {
    render(<DownloadButton audioFileId="file-123" format="mp3" />);
    expect(screen.getByRole('button', { name: /Download/i })).toBeInTheDocument();
  });

  it('renders format badge in uppercase', () => {
    render(<DownloadButton audioFileId="file-123" format="wav" />);
    expect(screen.getByText('WAV')).toBeInTheDocument();
  });

  it('defaults to MP3 badge when no format specified', () => {
    render(<DownloadButton audioFileId="file-123" />);
    expect(screen.getByText('MP3')).toBeInTheDocument();
  });

  it('disables button when no source is provided', () => {
    render(<DownloadButton />);
    const btn = screen.getByRole('button', { name: /Download/i });
    expect(btn).toBeDisabled();
  });

  it('enables button when audioFileId is provided', () => {
    render(<DownloadButton audioFileId="file-123" />);
    const btn = screen.getByRole('button', { name: /Download/i });
    expect(btn).not.toBeDisabled();
  });

  it('enables button when directUrl is provided', () => {
    render(<DownloadButton directUrl="https://example.com/audio.mp3" />);
    const btn = screen.getByRole('button', { name: /Download/i });
    expect(btn).not.toBeDisabled();
  });

  it('fetches signed URL from API when audioFileId is provided', async () => {
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        success: true,
        data: { signed_url: 'https://cdn.example.com/signed-audio.mp3' },
      }),
    });

    render(<DownloadButton audioFileId="file-123" format="mp3" />);
    const btn = screen.getByRole('button', { name: /Download/i });
    fireEvent.click(btn);

    await waitFor(() => {
      expect(mockFetch).toHaveBeenCalledWith('/api/audio/file-123');
    });
  });

  it('uses directUrl when no audioFileId is provided', async () => {
    const directUrl = 'https://example.com/direct-audio.mp3';

    render(<DownloadButton directUrl={directUrl} format="wav" />);
    const btn = screen.getByRole('button', { name: /Download/i });
    fireEvent.click(btn);

    // Should NOT call fetch since we have a direct URL
    await waitFor(() => {
      expect(mockFetch).not.toHaveBeenCalled();
    });
  });

  it('applies custom className', () => {
    const { container } = render(<DownloadButton audioFileId="file-123" className="my-custom" />);
    expect(container.firstChild).toHaveClass('my-custom');
  });
});
