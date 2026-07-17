/**
 * AudioPlayer Component Tests
 *
 * Sprint: S2.09 — TTS Generation UI
 */

import { render, screen, fireEvent } from '@testing-library/react';
import { describe, expect, it, vi, beforeEach } from 'vitest';

import { AudioPlayer } from '@/components/features/generate/audio-player';

// ---------------------------------------------------------------------------
// Mock HTMLMediaElement methods
// ---------------------------------------------------------------------------

beforeEach(() => {
  // HTMLMediaElement.play is not implemented in jsdom
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockImplementation(async () => {
    /* noop */
  });
  vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {
    /* noop */
  });
});

describe('AudioPlayer', () => {
  const testSrc = 'https://example.com/audio.mp3';

  it('renders play button initially', () => {
    render(<AudioPlayer src={testSrc} />);
    expect(screen.getByRole('button', { name: 'Play' })).toBeInTheDocument();
  });

  it('renders seek slider with label', () => {
    render(<AudioPlayer src={testSrc} />);
    expect(screen.getByRole('slider', { name: 'Seek' })).toBeInTheDocument();
  });

  it('renders time display with 0:00 / 0:00 initially', () => {
    render(<AudioPlayer src={testSrc} />);
    expect(screen.getByText('0:00 / 0:00')).toBeInTheDocument();
  });

  it('renders title when provided', () => {
    render(<AudioPlayer src={testSrc} title="My Audio" />);
    expect(screen.getByText('My Audio')).toBeInTheDocument();
  });

  it('does not render title when not provided', () => {
    render(<AudioPlayer src={testSrc} />);
    expect(screen.queryByText('My Audio')).toBeNull();
  });

  it('toggles play/pause on button click', () => {
    render(<AudioPlayer src={testSrc} />);
    const button = screen.getByRole('button', { name: 'Play' });

    // Click to play
    fireEvent.click(button);
    expect(screen.getByRole('button', { name: 'Pause' })).toBeInTheDocument();
  });

  it('renders an audio element with the provided src', () => {
    const { container } = render(<AudioPlayer src={testSrc} />);
    const audio = container.querySelector('audio');
    expect(audio).not.toBeNull();
    expect(audio?.src).toBe(testSrc);
    expect(audio?.preload).toBe('metadata');
  });

  it('renders mute button (hidden on mobile via CSS)', () => {
    render(<AudioPlayer src={testSrc} />);
    expect(screen.getByRole('button', { name: 'Mute' })).toBeInTheDocument();
  });

  it('toggles mute state', () => {
    render(<AudioPlayer src={testSrc} />);
    const muteBtn = screen.getByRole('button', { name: 'Mute' });
    fireEvent.click(muteBtn);
    expect(screen.getByRole('button', { name: 'Unmute' })).toBeInTheDocument();
  });

  it('applies custom className', () => {
    const { container } = render(<AudioPlayer src={testSrc} className="custom-class" />);
    expect(container.firstChild).toHaveClass('custom-class');
  });

  it('renders seek slider with --seek-percent CSS variable', () => {
    render(<AudioPlayer src={testSrc} />);
    const seek = screen.getByRole('slider', { name: 'Seek' });
    expect(seek.style.getPropertyValue('--seek-percent')).toBe('0%');
  });
});
