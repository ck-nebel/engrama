import type { HTMLAttributes } from 'react';
import { BLOOM, QUESTION_TYPE } from '@/lib/constants';
import { cn } from '@/lib/format';
import type { BloomLevel, QuestionType } from '@/lib/types';

type Tone = 'neutral' | 'primary' | 'success' | 'danger' | 'warning' | 'info';

const tones: Record<Tone, string> = {
  neutral: 'bg-surface-2 text-muted',
  primary: 'bg-primary-soft text-primary-soft-fg',
  success: 'bg-success-soft text-success',
  danger: 'bg-danger-soft text-danger',
  warning: 'bg-warning-soft text-warning',
  info: 'bg-info-soft text-info',
};

export function Badge({ tone = 'neutral', className, ...props }: HTMLAttributes<HTMLSpanElement> & { tone?: Tone }) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap',
        tones[tone],
        className,
      )}
      {...props}
    />
  );
}

export function BloomBadge({ level, className }: { level: BloomLevel; className?: string }) {
  return (
    <span
      title={BLOOM[level].description}
      className={cn(
        'inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap',
        BLOOM[level].badge,
        className,
      )}
    >
      {BLOOM[level].label}
    </span>
  );
}

export function TypeBadge({ type }: { type: QuestionType }) {
  return <Badge tone="neutral">{QUESTION_TYPE[type].label}</Badge>;
}
