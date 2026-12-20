import type { ReactNode } from 'react';
import { cn } from '../../lib/utils';

interface FieldRowProps {
  children: ReactNode;
  cols?: 1 | 2 | 3;
  className?: string;
}

export function FieldRow({ children, cols = 2, className }: FieldRowProps) {
  return (
    <div
      className={cn(
        'grid grid-cols-1 gap-3',
        cols === 2 && 'sm:grid-cols-2',
        cols === 3 && 'sm:grid-cols-3',
        className
      )}
    >
      {children}
    </div>
  );
}
