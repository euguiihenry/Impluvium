import type { ReactNode } from 'react';
import { cn } from '../../lib/utils';

interface FormSectionProps {
  title?: string;
  children: ReactNode;
  className?: string;
}

export function FormSection({ title, children, className }: FormSectionProps) {
  return (
    <section className={cn('space-y-3', className)}>
      {title && (
        <h3 className="text-[11px] font-semibold uppercase tracking-wider text-muted">
          {title}
        </h3>
      )}
      <div className="space-y-3">{children}</div>
    </section>
  );
}
