import { Check, ChevronDown, Flag, Pause, Pencil, Play, Quote, RotateCcw, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { BloomBadge, Badge, TypeBadge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { cn, formatDue, formatInterval, formatNumber, formatPercent } from '@/lib/format';
import { DIFFICULTY_LABELS, MATURITY_SINGULAR } from '@/lib/constants';
import type { Card } from '@/lib/types';

export function DifficultyDots({ value }: { value: number }) {
  return (
    <span
      className="inline-flex items-center gap-0.5"
      title={`Dificuldade: ${DIFFICULTY_LABELS[value]}`}
      aria-label={`Dificuldade ${value} de 5`}
    >
      {[1, 2, 3, 4, 5].map((i) => (
        <span key={i} className={cn('h-1.5 w-1.5 rounded-full', i <= value ? 'bg-muted' : 'bg-surface-3')} />
      ))}
    </span>
  );
}

export function QuestionItem({
  card,
  onEdit,
  onFlag,
  onUnflag,
  onToggleStatus,
  onReset,
  onDelete,
}: {
  card: Card;
  onEdit: () => void;
  onFlag: () => void;
  onUnflag: () => void;
  onToggleStatus: () => void;
  onReset: () => void;
  onDelete: () => void;
}) {
  const [open, setOpen] = useState(false);
  const suspended = card.status === 'suspended';

  return (
    <li className={cn('rounded-2xl border border-line bg-surface', suspended && 'opacity-70')}>
      <button
        type="button"
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        className="flex w-full items-start gap-3 px-4 py-3.5 text-left"
      >
        <div className="min-w-0 flex-1">
          <div className="mb-1.5 flex flex-wrap items-center gap-1.5">
            <TypeBadge type={card.type} />
            <BloomBadge level={card.bloomLevel} />
            <DifficultyDots value={card.difficulty} />
            <span className="text-xs text-subtle">· {card.topic}</span>
            {card.flagged && (
              <Badge tone="warning">
                <Flag className="h-3 w-3" /> Sinalizada
              </Badge>
            )}
            {suspended && <Badge>Suspensa</Badge>}
            {card.origin === 'user' && <Badge tone="info">Criada por você</Badge>}
          </div>
          <p className={cn('text-sm text-fg', !open && 'line-clamp-2')}>{card.question}</p>
        </div>
        <div className="flex shrink-0 flex-col items-end gap-1 text-right">
          <span className="text-xs text-muted">{MATURITY_SINGULAR[card.srs.maturity]}</span>
          {card.srs.dueAt && <span className="text-xs text-subtle">revisar {formatDue(card.srs.dueAt)}</span>}
          <ChevronDown className={cn('mt-1 h-4 w-4 text-subtle transition-transform', open && 'rotate-180')} />
        </div>
      </button>

      {open && (
        <div className="space-y-4 border-t border-line px-4 py-4 text-sm">
          {card.options && (
            <ul className="space-y-1.5">
              {card.options.map((o, i) => (
                <li
                  key={i}
                  className={cn(
                    'flex items-start gap-2 rounded-lg px-3 py-2',
                    i === card.correctOption ? 'bg-success-soft text-fg' : 'bg-surface-2 text-muted',
                  )}
                >
                  <span className="font-semibold">{card.type === 'multiple_choice' ? String.fromCharCode(65 + i) : ''}</span>
                  <span className="flex-1">{o}</span>
                  {i === card.correctOption && <Check className="h-4 w-4 text-success" aria-label="Correta" />}
                </li>
              ))}
            </ul>
          )}
          {card.type === 'short_answer' && (
            <div>
              <div className="text-xs font-medium uppercase tracking-wide text-subtle">Resposta esperada</div>
              <p className="mt-1 text-fg">{card.answer}</p>
              {card.keyPoints.length > 0 && (
                <ul className="mt-2 list-disc space-y-0.5 pl-5 text-muted">
                  {card.keyPoints.map((k) => (
                    <li key={k}>{k}</li>
                  ))}
                </ul>
              )}
            </div>
          )}
          {card.explanation && (
            <div>
              <div className="text-xs font-medium uppercase tracking-wide text-subtle">Explicação</div>
              <p className="mt-1 text-fg">{card.explanation}</p>
            </div>
          )}
          {card.sourceExcerpt && (
            <blockquote className="flex gap-2 rounded-xl bg-surface-2 px-3 py-2.5 text-muted">
              <Quote className="mt-0.5 h-4 w-4 shrink-0 text-subtle" />
              <div>
                <p className="italic">{card.sourceExcerpt}</p>
                {card.fidelityScore !== null && (
                  <p className="mt-1 text-xs not-italic text-subtle">
                    Trecho localizado no material: {formatPercent(card.fidelityScore)}
                  </p>
                )}
              </div>
            </blockquote>
          )}
          {card.flagReason && card.flagged && <p className="text-xs text-warning">Motivo da sinalização: {card.flagReason}</p>}
          <div className="flex flex-wrap gap-x-6 gap-y-1 text-xs text-muted tabular">
            <span>Revisões: {card.srs.reviewCount}</span>
            <span>Intervalo: {formatInterval(card.srs.intervalDays)}</span>
            <span>Fator de facilidade: {formatNumber(card.srs.easeFactor, 2)}</span>
            <span>Esquecimentos: {card.srs.lapses}</span>
            {card.srs.retrievability !== null && <span>Retenção estimada: {formatPercent(card.srs.retrievability)}</span>}
          </div>
          <div className="flex flex-wrap gap-2 pt-1">
            <Button size="sm" variant="outline" icon={<Pencil className="h-3.5 w-3.5" />} onClick={onEdit}>
              Editar
            </Button>
            {card.flagged ? (
              <Button size="sm" variant="outline" icon={<Flag className="h-3.5 w-3.5" />} onClick={onUnflag}>
                Remover sinalização
              </Button>
            ) : (
              <Button size="sm" variant="outline" icon={<Flag className="h-3.5 w-3.5" />} onClick={onFlag}>
                Sinalizar problema
              </Button>
            )}
            <Button
              size="sm"
              variant="outline"
              icon={suspended ? <Play className="h-3.5 w-3.5" /> : <Pause className="h-3.5 w-3.5" />}
              onClick={onToggleStatus}
            >
              {suspended ? 'Reativar' : 'Suspender'}
            </Button>
            {card.srs.reviewCount > 0 && (
              <Button size="sm" variant="ghost" icon={<RotateCcw className="h-3.5 w-3.5" />} onClick={onReset}>
                Reiniciar progresso
              </Button>
            )}
            <Button
              size="sm"
              variant="ghost"
              className="text-danger hover:text-danger"
              icon={<Trash2 className="h-3.5 w-3.5" />}
              onClick={onDelete}
            >
              Excluir
            </Button>
          </div>
        </div>
      )}
    </li>
  );
}
