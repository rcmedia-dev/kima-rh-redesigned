import { cn } from '../../lib/utils';

export type DsAvatarTone = 'brand' | 'indigo' | 'success' | 'info' | 'warning' | 'neutral';
export type DsAvatarSize = 'xs' | 'sm' | 'md' | 'lg' | 'xl';

const TONES: Record<DsAvatarTone, string> = {
  brand: 'bg-ds-brand-soft text-ds-brand-ink',
  indigo: 'bg-ds-brand-tint text-ds-brand-ink',
  success: 'bg-ds-success-soft text-ds-success-ink',
  info: 'bg-ds-info-soft text-ds-info-ink',
  warning: 'bg-ds-warning-soft text-ds-warning-ink',
  neutral: 'bg-ds-surface-muted text-ds-muted',
};

const SIZES: Record<DsAvatarSize, string> = {
  xs: 'h-6 w-6 text-[10px]',
  sm: 'h-7 w-7 text-[10.5px]',
  md: 'h-8 w-8 text-[11px]',
  lg: 'h-10 w-10 text-ds-sm',
  xl: 'h-[84px] w-[84px] text-ds-title',
};

interface DsAvatarProps {
  name: string;
  src?: string;
  tone?: DsAvatarTone;
  size?: DsAvatarSize;
  className?: string;
  ring?: boolean;
}

function getInitials(name: string) {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('');
}

export function DsAvatar({
  name,
  src,
  tone = 'brand',
  size = 'md',
  className,
  ring = false,
}: DsAvatarProps) {
  if (src) {
    return (
      <img
        src={src}
        alt={name}
        className={cn(
          'rounded-full object-cover',
          SIZES[size].split(' ').filter((cls) => cls.startsWith('h-') || cls.startsWith('w-')).join(' '),
          ring && 'ring-4 ring-ds-surface',
          className
        )}
      />
    );
  }

  return (
    <span
      aria-hidden="true"
      className={cn(
        'inline-flex shrink-0 items-center justify-center rounded-full font-bold tracking-tight',
        TONES[tone],
        SIZES[size],
        ring && 'ring-4 ring-ds-surface',
        className
      )}
    >
      {getInitials(name)}
    </span>
  );
}
