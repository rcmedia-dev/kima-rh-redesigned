import type { HTMLAttributes } from 'react';
import { cn } from '../../lib/utils';

export function DsCard({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn('rounded-ds border border-ds-line bg-ds-surface', className)}
      {...props}
    />
  );
}

export function DsCardHeader({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return <div className={cn('flex items-start justify-between gap-4 px-5 py-4', className)} {...props} />;
}

export function DsCardTitle({ className, ...props }: HTMLAttributes<HTMLHeadingElement>) {
  return <h3 className={cn('text-ds-heading text-ds-ink', className)} {...props} />;
}

export function DsCardDescription({ className, ...props }: HTMLAttributes<HTMLParagraphElement>) {
  return <p className={cn('mt-0.5 text-ds-xs text-ds-muted', className)} {...props} />;
}

export function DsCardBody({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return <div className={cn('px-5 pb-5', className)} {...props} />;
}

export function DsCardFooter({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return <div className={cn('border-t border-ds-line-soft px-5 py-3', className)} {...props} />;
}
