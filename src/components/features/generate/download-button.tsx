/**
 * Download Button Component
 *
 * Triggers a browser download of the generated audio file by
 * fetching a fresh signed URL from the audio download API.
 *
 * Sprint: S2.09 — TTS Generation UI
 * @see docs/sprints/phase-2-core-tts/S2.09-tts-generation-ui.md §3.6
 */

'use client';

import { useCallback, useState } from 'react';
import { Download } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface DownloadButtonProps {
  /** Audio file ID (used to fetch fresh signed URL from /api/audio/:id) */
  audioFileId?: string | null;
  /** Direct signed URL (fallback if no audioFileId) */
  directUrl?: string | null;
  /** Audio format for the badge and filename extension */
  format?: string;
  /** Additional class names */
  className?: string;
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

export function DownloadButton({
  audioFileId,
  directUrl,
  format = 'mp3',
  className,
}: DownloadButtonProps) {
  const [isDownloading, setIsDownloading] = useState(false);

  const handleDownload = useCallback(async () => {
    setIsDownloading(true);

    try {
      let downloadUrl = directUrl;

      // If we have an audioFileId, fetch a fresh signed URL
      if (audioFileId) {
        const res = await fetch(`/api/audio/${audioFileId}`);
        if (!res.ok) {
          throw new Error('Failed to get download URL');
        }
        const json = (await res.json()) as {
          success: boolean;
          data?: { signed_url?: string };
        };
        downloadUrl = json.data?.signed_url ?? null;
      }

      if (!downloadUrl) {
        throw new Error('No download URL available');
      }

      // Trigger browser download
      const timestamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
      const filename = `voxora-${timestamp}.${format}`;

      const link = document.createElement('a');
      link.href = downloadUrl;
      link.download = filename;
      link.rel = 'noopener noreferrer';
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    } catch {
      // Let the caller handle via toast if needed — for now silent fail
    } finally {
      setIsDownloading(false);
    }
  }, [audioFileId, directUrl, format]);

  const hasSource = !!(audioFileId || directUrl);

  return (
    <div className={cn('flex items-center gap-2', className)}>
      <Button
        variant="secondary"
        size="sm"
        onClick={handleDownload}
        disabled={!hasSource || isDownloading}
      >
        <Download className="h-4 w-4" />
        {isDownloading ? 'Downloading…' : 'Download'}
      </Button>
      <Badge variant="info">{format.toUpperCase()}</Badge>
    </div>
  );
}
