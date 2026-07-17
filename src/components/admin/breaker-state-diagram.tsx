'use client';

import { Card } from '@/components/ui/card';

const NODE_CLASS =
  'border-border bg-surface-elevated/50 rounded-md border px-3 py-2 text-center text-caption font-semibold tracking-wide';

const EDGE_CLASS = 'text-caption text-foreground-muted text-center';

export function BreakerStateDiagram() {
  return (
    <Card className="p-4">
      <div className="mb-3 flex items-center justify-between">
        <h3 className="text-h4">State Transition Model</h3>
        <p className="text-caption text-foreground-muted">Auto and manual transitions</p>
      </div>

      <div className="grid gap-2 md:grid-cols-3">
        <div className={NODE_CLASS}>CLOSED</div>
        <div className={NODE_CLASS}>OPEN</div>
        <div className={NODE_CLASS}>HALF_OPEN</div>

        <div className={EDGE_CLASS}>Failures ≥ threshold</div>
        <div className={EDGE_CLASS}>Cooldown elapsed</div>
        <div className={EDGE_CLASS}>Success probe</div>

        <div className={NODE_CLASS}>OPEN</div>
        <div className={NODE_CLASS}>HALF_OPEN</div>
        <div className={NODE_CLASS}>CLOSED</div>
      </div>

      <p className="text-caption text-foreground-muted mt-3">
        Manual override actions can force OPEN, force CLOSE, or RESET regardless of auto state.
      </p>
    </Card>
  );
}
