import type { LucideIcon } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { cn } from '@/lib/utils';

type StatTone = 'default' | 'success' | 'warning' | 'danger';

const toneStyles: Record<StatTone, string> = {
  default: 'bg-primary/10 text-primary',
  success: 'bg-green-500/10 text-green-600',
  warning: 'bg-amber-500/10 text-amber-600',
  danger: 'bg-red-500/10 text-red-600',
};

export interface StatCardProps {
  label: string;
  value: string;
  description?: string;
  icon: LucideIcon;
  tone?: StatTone;
}

export function StatCard({
  label,
  value,
  description,
  icon: Icon,
  tone = 'default',
}: StatCardProps) {
  return (
    <Card className="p-5">
      <div className="flex items-start justify-between gap-4">
        <div>
          <p className="text-caption text-foreground-muted font-semibold tracking-wider uppercase">
            {label}
          </p>
          <p className="text-h3 mt-1">{value}</p>
          {description ? (
            <p className="text-body-sm text-foreground-muted mt-1">{description}</p>
          ) : null}
        </div>

        <div className={cn('rounded-lg p-2.5', toneStyles[tone])}>
          <Icon className="h-5 w-5" />
        </div>
      </div>
    </Card>
  );
}
