import type { LucideIcon } from 'lucide-react';

import { Card } from '@/components/ui/card';

type AdminPlaceholderPageProps = {
  title: string;
  description: string;
  sprintLabel: string;
  sprintDescription: string;
  icon: LucideIcon;
  iconWrapperClass: string;
  iconClass: string;
};

export function AdminPlaceholderPage({
  title,
  description,
  sprintLabel,
  sprintDescription,
  icon: Icon,
  iconWrapperClass,
  iconClass,
}: AdminPlaceholderPageProps) {
  return (
    <>
      <h1 className="text-h2 mb-1">{title}</h1>
      <p className="text-body-sm text-foreground-muted mb-8">{description}</p>

      <Card className="flex flex-col items-center gap-4 py-16 text-center">
        <div className={`${iconWrapperClass} rounded-xl p-4`}>
          <Icon className={`${iconClass} h-8 w-8`} />
        </div>
        <h2 className="text-h3">Coming in {sprintLabel}</h2>
        <p className="text-body-sm text-foreground-muted max-w-md">{sprintDescription}</p>
      </Card>
    </>
  );
}
