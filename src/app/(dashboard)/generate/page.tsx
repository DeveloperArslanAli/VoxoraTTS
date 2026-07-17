/**
 * TTS Generation Page
 *
 * Primary user-facing feature: text input form with real-time char/token
 * counter, generate button, progress indicator, embedded audio player,
 * and download button. Supports both sync (<500 chars) and async (>=500)
 * generation flows.
 *
 * Sprint: S2.09 — TTS Generation UI
 * @see docs/sprints/phase-2-core-tts/S2.09-tts-generation-ui.md §3.1–3.6
 */

'use client';

import { useCallback, useState } from 'react';
import { Mic, Sparkles } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { useToast } from '@/components/ui/toast';
import { TokenCostPreview } from '@/components/features/token/token-cost-preview';
import { CharTokenCounter } from '@/components/features/generate/char-token-counter';
import { GenerationProgress } from '@/components/features/generate/generation-progress';
import { AudioPlayer } from '@/components/features/generate/audio-player';
import { DownloadButton } from '@/components/features/generate/download-button';
import { useCurrentSubscription } from '@/hooks/use-current-subscription';
import { calculateTokenCost } from '@/lib/services/token-service';
import { TOKEN_MAX_TEXT_LENGTH, SYNC_CHAR_LIMIT } from '@/config/constants';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

type GenerateState = 'idle' | 'submitting' | 'async-progress' | 'done' | 'error';

interface SyncResult {
  audioUrl: string;
  format: string;
  durationSec: number;
  tokensConsumed: number;
  audioFileId: string | null;
}

interface AsyncResult {
  jobId: string;
}

type OutputFormat = 'mp3' | 'wav';

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

export default function GeneratePage() {
  const { toast } = useToast();
  const {
    subscription,
    isLoading: subLoading,
    refresh: refreshSubscription,
  } = useCurrentSubscription();

  // ----- Form state -----
  const [text, setText] = useState('');
  const [format, setFormat] = useState<OutputFormat>('mp3');
  const [state, setState] = useState<GenerateState>('idle');
  const [isSubmitting, setIsSubmitting] = useState(false);

  // ----- Result state -----
  const [syncResult, setSyncResult] = useState<SyncResult | null>(null);
  const [asyncResult, setAsyncResult] = useState<AsyncResult | null>(null);

  // ----- Derived values -----
  const tokenBalance = subscription?.token_balance ?? 0;
  const estimate = calculateTokenCost(text);
  const canGenerate =
    text.trim().length > 0 && estimate.isValid && estimate.tokens <= tokenBalance && !isSubmitting;

  // ----- Submit handler -----
  const handleGenerate = useCallback(async () => {
    if (!canGenerate) return;

    setIsSubmitting(true);
    setState('submitting');
    setSyncResult(null);
    setAsyncResult(null);

    try {
      const res = await fetch('/api/tts/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text,
          format,
        }),
      });

      const json = await res.json();

      if (!res.ok || !json.success) {
        const errMsg = json.error?.message ?? 'Generation failed. Please try again.';
        const errCode = json.error?.code;

        // Specific user-facing messages
        if (errCode === 'INSUFFICIENT_TOKENS') {
          toast({ title: 'Insufficient tokens', description: errMsg, variant: 'error' });
        } else if (errCode === 'NO_SUBSCRIPTION') {
          toast({ title: 'No active subscription', description: errMsg, variant: 'error' });
        } else if (errCode === 'SERVICE_UNAVAILABLE') {
          toast({
            title: 'Service unavailable',
            description: 'All TTS providers are currently unavailable. Please try again later.',
            variant: 'error',
          });
        } else {
          toast({ title: 'Generation failed', description: errMsg, variant: 'error' });
        }

        setState('error');
        return;
      }

      const data = json.data;

      // Async path (>= 500 chars)
      if (data.async) {
        setAsyncResult({ jobId: data.job_id });
        setState('async-progress');
        toast({
          title: 'Job submitted',
          description: 'Your audio is being generated.',
          variant: 'info',
        });
        return;
      }

      // Sync path (< 500 chars)
      const audioDataUrl = `data:audio/${data.format === 'wav' ? 'wav' : 'mpeg'};base64,${data.audio}`;
      setSyncResult({
        audioUrl: audioDataUrl,
        format: data.format,
        durationSec: data.duration_sec,
        tokensConsumed: data.tokens_consumed,
        audioFileId: data.audio_file_id ?? null,
      });
      setState('done');
      toast({ title: 'Audio generated!', variant: 'success' });

      // Refresh token balance
      refreshSubscription();
    } catch {
      toast({
        title: 'Network error',
        description: 'Please check your connection.',
        variant: 'error',
      });
      setState('error');
    } finally {
      setIsSubmitting(false);
    }
  }, [canGenerate, text, format, toast, refreshSubscription]);

  // ----- Async job callbacks -----
  const handleAsyncComplete = useCallback(
    (audioUrl: string, durationSec: number | null) => {
      setSyncResult({
        audioUrl,
        format,
        durationSec: durationSec ?? 0,
        tokensConsumed: estimate.tokens,
        audioFileId: null, // async path — use direct URL
      });
      setState('done');
      toast({ title: 'Audio generated!', variant: 'success' });
      refreshSubscription();
    },
    [format, estimate.tokens, toast, refreshSubscription],
  );

  const handleAsyncFailed = useCallback(
    (error: string) => {
      setState('error');
      toast({
        title: 'Generation failed',
        description: error,
        variant: 'error',
      });
      refreshSubscription(); // Tokens were refunded server-side
    },
    [toast, refreshSubscription],
  );

  const handleAsyncCancel = useCallback(() => {
    setState('idle');
    setAsyncResult(null);
  }, []);

  // ----- Reset for new generation -----
  const handleNewGeneration = useCallback(() => {
    setState('idle');
    setSyncResult(null);
    setAsyncResult(null);
  }, []);

  // ----- Render -----
  return (
    <>
      <h1 className="text-h2 mb-1">Text-to-Speech Generation</h1>
      <p className="text-body-sm text-foreground-muted mb-8">
        Convert your text into natural-sounding speech.
      </p>

      <div className="grid gap-6 lg:grid-cols-3">
        {/* ===== Left: Input Form (2/3 width on lg) ===== */}
        <Card className="lg:col-span-2">
          {/* Textarea */}
          <label htmlFor="tts-input" className="text-body-sm mb-2 block font-semibold">
            Enter your text
          </label>
          <textarea
            id="tts-input"
            value={text}
            onChange={(e) => setText(e.target.value)}
            maxLength={TOKEN_MAX_TEXT_LENGTH}
            rows={8}
            disabled={state === 'async-progress' || isSubmitting}
            placeholder="Type or paste the text you want to convert to speech…"
            className={[
              'border-border bg-surface-card w-full rounded-md border px-3 py-2',
              'text-body text-foreground font-body',
              'placeholder:text-foreground-muted',
              'min-h-40 resize-y transition-colors duration-150 outline-none',
              'focus-visible:border-primary focus-visible:ring-primary/50 focus-visible:ring-2',
              (state === 'async-progress' || isSubmitting) &&
                'bg-disabled text-disabled-foreground cursor-not-allowed',
            ]
              .filter(Boolean)
              .join(' ')}
          />

          {/* Char/Token counter */}
          <div className="mt-2">
            <CharTokenCounter text={text} />
          </div>

          {/* Token cost preview + balance check */}
          <div className="mt-2">
            {subLoading ? (
              <Skeleton className="h-5 w-40" />
            ) : (
              <TokenCostPreview text={text} availableBalance={tokenBalance} />
            )}
          </div>

          {/* Format selector + Generate button */}
          <div className="mt-6 flex flex-wrap items-center gap-4">
            {/* Output format */}
            <div className="flex items-center gap-2">
              <span className="text-caption text-foreground-muted">Format:</span>
              <select
                value={format}
                onChange={(e) => setFormat(e.target.value as OutputFormat)}
                disabled={state === 'async-progress' || isSubmitting}
                className={[
                  'border-border bg-surface-card rounded-md border px-2 py-1.5',
                  'text-body-sm text-foreground outline-none',
                  'focus-visible:border-primary focus-visible:ring-primary/50 focus-visible:ring-2',
                ].join(' ')}
              >
                <option value="mp3">MP3</option>
                <option value="wav">WAV</option>
              </select>
            </div>

            {/* Sync/Async indicator */}
            {text.trim().length > 0 && (
              <span className="text-caption text-foreground-muted">
                {text.length >= SYNC_CHAR_LIMIT ? 'Async (background job)' : 'Instant'}
              </span>
            )}

            <div className="flex-1" />

            {/* Generate or New Generation button */}
            {state === 'done' ? (
              <Button variant="secondary" onClick={handleNewGeneration}>
                <Sparkles className="h-4 w-4" />
                New Generation
              </Button>
            ) : (
              <Button variant="primary" size="lg" onClick={handleGenerate} disabled={!canGenerate}>
                {isSubmitting ? (
                  <>
                    <span className="border-on-primary h-4 w-4 animate-spin rounded-full border-2 border-t-transparent" />
                    Generating…
                  </>
                ) : (
                  <>
                    <Mic className="h-4 w-4" />
                    Generate Speech
                  </>
                )}
              </Button>
            )}
          </div>
        </Card>

        {/* ===== Right: Result Panel (1/3 width on lg) ===== */}
        <div className="space-y-4">
          {/* Progress indicator — async jobs */}
          {state === 'async-progress' && asyncResult && (
            <Card>
              <h3 className="text-body-sm mb-3 font-semibold">Generation Progress</h3>
              <GenerationProgress
                jobId={asyncResult.jobId}
                onComplete={handleAsyncComplete}
                onFailed={handleAsyncFailed}
                onCancel={handleAsyncCancel}
              />
            </Card>
          )}

          {/* Submitting skeleton */}
          {state === 'submitting' && (
            <Card>
              <Skeleton className="mb-3 h-5 w-32" />
              <Skeleton className="mb-2 h-12 w-full" />
              <Skeleton className="h-4 w-48" />
            </Card>
          )}

          {/* Audio player + download — done state */}
          {state === 'done' && syncResult && (
            <>
              <Card>
                <h3 className="text-body-sm mb-3 font-semibold">Generated Audio</h3>
                <AudioPlayer src={syncResult.audioUrl} />
                <div className="text-caption text-foreground-muted mt-3 flex items-center justify-between">
                  <span>Duration: {syncResult.durationSec.toFixed(1)}s</span>
                  <span>{syncResult.tokensConsumed} tokens</span>
                </div>
              </Card>

              <DownloadButton
                audioFileId={syncResult.audioFileId}
                directUrl={syncResult.audioUrl}
                format={syncResult.format}
              />
            </>
          )}

          {/* Error state — retry hint */}
          {state === 'error' && (
            <Card>
              <div className="flex flex-col items-center gap-3 py-4 text-center">
                <div className="bg-error/10 rounded-xl p-3">
                  <Mic className="text-error h-6 w-6" />
                </div>
                <p className="text-body-sm text-foreground-muted">
                  Something went wrong. Adjust your text and try again.
                </p>
                <Button variant="ghost" size="sm" onClick={handleNewGeneration}>
                  Try Again
                </Button>
              </div>
            </Card>
          )}

          {/* Idle state — help text */}
          {state === 'idle' && !text.trim() && (
            <Card>
              <div className="flex flex-col items-center gap-3 py-6 text-center">
                <div className="bg-primary/10 rounded-xl p-3">
                  <Mic className="text-primary h-6 w-6" />
                </div>
                <p className="text-body-sm text-foreground-muted max-w-xs">
                  Enter text on the left, choose your format, and click Generate to create audio.
                </p>
              </div>
            </Card>
          )}
        </div>
      </div>
    </>
  );
}
