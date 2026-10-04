import { Info } from 'lucide-react';
import { useEffect, useState } from 'react';
import { ChipToggle, Field, Input, Segmented } from '@/components/ui/form';
import { Alert } from '@/components/ui/feedback';
import { BLOOM, BLOOM_ORDER, QUESTION_TYPE } from '@/lib/constants';
import { useGenerationOptions } from '@/lib/queries';
import type { BloomLevel, GenerationParams, QuestionType } from '@/lib/types';

export function suggestedCount(words: number): number {
  return Math.max(5, Math.min(20, Math.round(words / 120)));
}

export type GenerationValues = Pick<GenerationParams, 'count' | 'bloomLevels' | 'types' | 'difficulty' | 'focus'>;

export function defaultGenerationValues(count: number): GenerationValues {
  return {
    count,
    bloomLevels: ['remember', 'understand', 'apply', 'analyze'],
    types: ['multiple_choice', 'short_answer', 'true_false'],
    difficulty: 'auto',
    focus: '',
  };
}

export function validateGeneration(v: GenerationValues): string | null {
  if (!v.count || v.count < 1) return 'Escolha quantas perguntas gerar.';
  if (v.bloomLevels.length === 0) return 'Escolha pelo menos um nível da Taxonomia de Bloom.';
  if (v.types.length === 0) return 'Escolha pelo menos um tipo de pergunta.';
  return null;
}

export function GenerationForm({
  value,
  onChange,
  maxCount = 40,
}: {
  value: GenerationValues;
  onChange: (v: GenerationValues) => void;
  maxCount?: number;
}) {
  const options = useGenerationOptions();
  const [countText, setCountText] = useState(String(value.count));
  useEffect(() => setCountText(String(value.count)), [value.count]);

  const toggleBloom = (l: BloomLevel) =>
    onChange({
      ...value,
      bloomLevels: value.bloomLevels.includes(l) ? value.bloomLevels.filter((x) => x !== l) : [...value.bloomLevels, l],
    });
  const toggleType = (t: QuestionType) =>
    onChange({ ...value, types: value.types.includes(t) ? value.types.filter((x) => x !== t) : [...value.types, t] });

  return (
    <div className="space-y-6">
      {options.data?.llm.demo && (
        <Alert tone="warning" title="Modo demonstração">
          Nenhum provedor de IA está configurado no servidor. As perguntas serão criadas por uma heurística simples (lacunas e
          verdadeiro/falso), apenas nos níveis “lembrar” e “compreender”. Configure um provedor para usar o LLM.
        </Alert>
      )}

      <Field label="Quantas perguntas?" hint={`Sugestão para o tamanho do texto. Máximo de ${maxCount} por vez.`}>
        <div className="flex items-center gap-4">
          <input
            type="range"
            min={1}
            max={maxCount}
            value={value.count}
            onChange={(e) => onChange({ ...value, count: Number(e.target.value) })}
            className="h-2 flex-1 cursor-pointer accent-[var(--app-primary)]"
            aria-label="Quantidade de perguntas"
          />
          <Input
            type="number"
            min={1}
            max={maxCount}
            value={countText}
            onChange={(e) => {
              setCountText(e.target.value);
              const n = Number(e.target.value);
              if (Number.isInteger(n) && n >= 1 && n <= maxCount) onChange({ ...value, count: n });
            }}
            className="w-20 text-center tabular"
            aria-label="Quantidade de perguntas (número)"
          />
        </div>
      </Field>

      <Field
        label="Níveis cognitivos (Taxonomia de Bloom)"
        hint="As perguntas são distribuídas igualmente entre os níveis escolhidos."
      >
        <div className="flex flex-wrap gap-2">
          {BLOOM_ORDER.map((l) => (
            <ChipToggle
              key={l}
              selected={value.bloomLevels.includes(l)}
              onToggle={() => toggleBloom(l)}
              title={BLOOM[l].description}
            >
              {BLOOM[l].label}
            </ChipToggle>
          ))}
        </div>
      </Field>

      <Field label="Tipos de pergunta" hint="Perguntas abertas exigem lembrar a resposta (e não só reconhecê-la).">
        <div className="flex flex-wrap gap-2">
          {(Object.keys(QUESTION_TYPE) as QuestionType[]).map((t) => (
            <ChipToggle key={t} selected={value.types.includes(t)} onToggle={() => toggleType(t)}>
              {QUESTION_TYPE[t].label}
            </ChipToggle>
          ))}
        </div>
      </Field>

      <Field label="Dificuldade">
        <div className="space-y-2">
          <Segmented
            size="sm"
            ariaLabel="Dificuldade"
            value={value.difficulty}
            onChange={(d) => onChange({ ...value, difficulty: d })}
            options={[
              { value: 'auto', label: 'Automática' },
              { value: 'easier', label: 'Mais fácil' },
              { value: 'standard', label: 'Padrão' },
              { value: 'harder', label: 'Mais difícil' },
            ]}
          />
          {value.difficulty === 'auto' && (
            <p className="flex items-start gap-1.5 text-xs text-muted">
              <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              Ajusta a dificuldade ao seu desempenho neste material, mantendo as perguntas na “zona de esforço” que favorece a
              memória.
            </p>
          )}
        </div>
      </Field>

      <Field label="Foco (opcional)" hint="Ex.: “fase escura da fotossíntese”. As perguntas continuam restritas ao seu texto.">
        <Input
          value={value.focus ?? ''}
          maxLength={300}
          onChange={(e) => onChange({ ...value, focus: e.target.value })}
          placeholder="Algum tópico que você quer priorizar?"
        />
      </Field>
    </div>
  );
}
