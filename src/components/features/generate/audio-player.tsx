/**
 * Audio Player Component
 *
 * Custom-styled HTML5 audio player with play/pause, seek, volume,
 * and duration display. Accepts a signed URL as source.
 *
 * Sprint: S2.09 — TTS Generation UI
 * @see docs/sprints/phase-2-core-tts/S2.09-tts-generation-ui.md §3.5
 */

'use client';

import { useCallback, useRef, useState } from 'react';
import { Play, Pause, Volume2, VolumeX } from 'lucide-react';
import { cn } from '@/lib/utils';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface AudioPlayerProps {
  /** Audio source URL (signed URL) */
  src: string;
  /** Optional title displayed above the player */
  title?: string;
  /** Additional class names */
  className?: string;
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/**
 * Format seconds into M:SS display.
 */
function formatTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${m}:${s.toString().padStart(2, '0')}`;
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

export function AudioPlayer({ src, title, className }: AudioPlayerProps) {
  const audioRef = useRef<HTMLAudioElement>(null);

  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolume] = useState(1);
  const [isMuted, setIsMuted] = useState(false);

  // ----- Event handlers -----

  const handleLoadedMetadata = useCallback(() => {
    if (audioRef.current) {
      setDuration(audioRef.current.duration);
    }
  }, []);

  const handleTimeUpdate = useCallback(() => {
    if (audioRef.current) {
      setCurrentTime(audioRef.current.currentTime);
    }
  }, []);

  const handleEnded = useCallback(() => {
    setIsPlaying(false);
    setCurrentTime(0);
  }, []);

  // ----- Controls -----

  const togglePlay = useCallback(() => {
    const audio = audioRef.current;
    if (!audio) return;

    if (isPlaying) {
      audio.pause();
      setIsPlaying(false);
    } else {
      audio.play().catch(() => {
        // Autoplay blocked — user will need to click again
      });
      setIsPlaying(true);
    }
  }, [isPlaying]);

  const handleSeek = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const audio = audioRef.current;
    if (!audio) return;
    const newTime = parseFloat(e.target.value);
    audio.currentTime = newTime;
    setCurrentTime(newTime);
  }, []);

  const handleVolumeChange = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const audio = audioRef.current;
    if (!audio) return;
    const newVolume = parseFloat(e.target.value);
    audio.volume = newVolume;
    setVolume(newVolume);
    setIsMuted(newVolume === 0);
  }, []);

  const toggleMute = useCallback(() => {
    const audio = audioRef.current;
    if (!audio) return;
    if (isMuted) {
      audio.volume = volume || 0.5;
      setVolume(volume || 0.5);
      setIsMuted(false);
    } else {
      audio.volume = 0;
      setIsMuted(true);
    }
  }, [isMuted, volume]);

  // ----- Reset on src change (React-recommended pattern) -----
  const [activeSrc, setActiveSrc] = useState(src);
  if (src !== activeSrc) {
    setActiveSrc(src);
    setIsPlaying(false);
    setCurrentTime(0);
    setDuration(0);
  }

  const seekPercent = duration > 0 ? (currentTime / duration) * 100 : 0;

  return (
    <div className={cn('border-border bg-surface-card rounded-lg border p-4', className)}>
      {/* Hidden native audio element */}
      <audio
        ref={audioRef}
        src={src}
        preload="metadata"
        onLoadedMetadata={handleLoadedMetadata}
        onTimeUpdate={handleTimeUpdate}
        onEnded={handleEnded}
      />

      {title && <p className="text-body-sm mb-3 truncate font-medium">{title}</p>}

      <div className="flex items-center gap-3">
        {/* Play / Pause */}
        <button
          type="button"
          onClick={togglePlay}
          className={cn(
            'inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full',
            'bg-primary text-on-primary shadow-button',
            'hover:bg-primary-light active:bg-primary-dark',
            'transition-colors duration-150 outline-none',
            'focus-visible:ring-primary/50 focus-visible:ring-2 focus-visible:ring-offset-2',
          )}
          aria-label={isPlaying ? 'Pause' : 'Play'}
        >
          {isPlaying ? <Pause className="h-4 w-4" /> : <Play className="ml-0.5 h-4 w-4" />}
        </button>

        {/* Time display */}
        <span className="text-caption text-foreground-muted w-20 shrink-0 text-center tabular-nums">
          {formatTime(currentTime)} / {formatTime(duration)}
        </span>

        {/* Seek bar */}
        <input
          type="range"
          min={0}
          max={duration || 0}
          step={0.1}
          value={currentTime}
          onChange={handleSeek}
          className="audio-range h-1.5 flex-1"
          aria-label="Seek"
          style={
            {
              '--seek-percent': `${seekPercent}%`,
            } as React.CSSProperties
          }
        />

        {/* Volume */}
        <div className="hidden items-center gap-1.5 sm:flex">
          <button
            type="button"
            onClick={toggleMute}
            className="text-foreground-muted hover:text-foreground rounded p-1 transition-colors"
            aria-label={isMuted ? 'Unmute' : 'Mute'}
          >
            {isMuted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
          </button>
          <input
            type="range"
            min={0}
            max={1}
            step={0.05}
            value={isMuted ? 0 : volume}
            onChange={handleVolumeChange}
            className="audio-range h-1 w-16"
            aria-label="Volume"
            style={
              {
                '--seek-percent': `${(isMuted ? 0 : volume) * 100}%`,
              } as React.CSSProperties
            }
          />
        </div>
      </div>
    </div>
  );
}
