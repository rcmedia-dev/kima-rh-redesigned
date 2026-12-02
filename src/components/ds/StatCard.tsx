import type { LucideIcon } from 'lucide-react';
import { ArrowDownRight, ArrowUpRight } from 'lucide-react';
import { cn } from '../../lib/utils';
import { DsCard } from './Card';

export type DsStatTone = 'brand' | 'success' | 'warning' | 'info';

const TONES: Record<DsStatTone, string> = {
  brand: 'bg-ds-brand-soft text-ds-brand',
  success: 'bg-ds-success-soft text-ds-success',
  warning: 'bg-ds-warning-soft text-ds-warning',
  info: 'bg-ds-info-soft text-ds-info',
};

interface DsStatCardProps {
  label: string;
  value: string;
  icon: LucideIcon;
  tone?: DsStatTone;
  change?: string;
  trend?: 'up' | 'down';
  hint?: string;
  className?: string;
}

export function DsStatCard({
  label,
  value,
  icon: Icon,
  tone = 'brand',
  change,
  trend = 'up',
  hint,
  className,
}: DsStatCardProps) {
  return (
    <DsCard className={cn('p-4', className)}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-ds-sm font-medium text-ds-muted">{label}</p>
          <p className="mt-1 text-ds-title text-ds-ink tabular-nums">{value}</p>
        </div>
        <div className={cn('flex h-8 w-8 shrink-0 items-center justify-center rounded-ds-sm', TONES[tone])}>
          <Icon className="h-4 w-4" />
        </div>
      </div>
      {(change || hint) && (
        <div className="mt-3 flex items-center gap-1.5">
          {change && (
            <>
              {trend === 'up' ? (
                <ArrowUpRight className="h-3.5 w-3.5 text-ds-success" />
              ) : (
                <ArrowDownRight className="h-3.5 w-3.5 text-ds-danger" />
              )}
              <span
                className={cn(
                  'text-ds-sm font-bold',
                  trend === 'up' ? 'text-ds-success-ink' : 'text-ds-danger-ink'
                )}
              >
                {change}
              </span>
            </>
          )}
          {hint && <span className="text-ds-xs text-ds-subtle">{hint}</span>}
        </div>
      )}
    </DsCard>
  );
}
