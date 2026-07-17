'use client';

import { ArrowDown, ArrowUp } from 'lucide-react';

import { Button } from '@/components/ui/button';

interface PriorityOrderProps {
  priority: number;
  isFirst: boolean;
  isLast: boolean;
  onMoveUp: () => void;
  onMoveDown: () => void;
}

export function PriorityOrder({
  priority,
  isFirst,
  isLast,
  onMoveUp,
  onMoveDown,
}: PriorityOrderProps) {
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-3">
        <p className="text-body-sm font-medium">Priority</p>
        <span className="text-caption text-foreground-muted">{priority}</span>
      </div>

      <div className="flex items-center gap-2">
        <Button variant="ghost" size="sm" disabled={isFirst} onClick={onMoveUp}>
          <ArrowUp className="h-4 w-4" />
          Move Up
        </Button>
        <Button variant="ghost" size="sm" disabled={isLast} onClick={onMoveDown}>
          <ArrowDown className="h-4 w-4" />
          Move Down
        </Button>
      </div>
    </div>
  );
}
