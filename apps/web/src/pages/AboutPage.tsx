import { Brain, CalendarClock, Layers, ListChecks, MessageSquareQuote, ShieldCheck, Shuffle, Sparkles } from 'lucide-react';
import type { ReactNode } from 'react';
import { Card, CardBody } from '@/components/ui/card';
import { PageHeader } from '@/components/ui/misc';
import { BLOOM, BLOOM_ORDER } from '@/lib/constants';

function Principle({ icon, title, children, source }: { icon: ReactNode; title: string; children: ReactNode; source: string }) {
  return (
    <Card>
      <CardBody className="flex gap-4">
        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-primary">{icon}</div>
        <div>
          <h3 className="font-semibold text-fg">{title}</h3>
          <div className="mt-1 space-y-2 text-sm leading-relaxed text-muted">{children}</div>
          <div className="mt-2 text-xs text-subtle">{source}</div>
        </div>
      </CardBody>
    </Card>
  );
}

export function AboutPage() {
  return (
    <div className="mx-auto max-w-4xl space-y-8">
      <PageHeader
        eyebrow="Como funciona"
        title="A ciência por trás da plataforma"
        description="Cada recurso do Engrama transforma em software um resultado experimental da Psicologia Cognitiva."
      />

      <div className="grid gap-4">
        <Principle
          icon={<Brain className="h-5 w-5" />}
          title="Prática de recuperação (efeito de teste)"
          source="Roediger & Karpicke (2006); Karpicke & Blunt (2011)"
        >
          <p>
            Tentar lembrar uma informação a fortalece mais do que relê-la. Por isso as perguntas aparecem sem a resposta: você
            primeiro tenta evocar, depois confere. A releitura dá uma “ilusão de competência”: parece que funciona, mas o conteúdo
            é esquecido mais rápido.
          </p>
        </Principle>
        <Principle
          icon={<CalendarClock className="h-5 w-5" />}
          title="Repetição espaçada com o algoritmo SM-2"
          source="Woźniak (1990); Rohrer & Taylor (2007)"
        >
          <p>
            Depois de cada resposta, você dá uma nota de 0 a 5. O SM-2 usa essa nota para decidir quando a pergunta volta: 1 dia,
            depois 6 dias, depois o intervalo anterior multiplicado pelo fator de facilidade (EF, que começa em 2,5 e muda
            conforme as notas). Notas abaixo de 3 recomeçam a sequência; notas abaixo de 4 fazem a pergunta voltar ainda na mesma
            sessão.
          </p>
          <p className="rounded-lg bg-surface-2 px-3 py-2 font-mono text-xs text-fg">
            EF′ = EF + (0,1 − (5 − q) × (0,08 + (5 − q) × 0,02)), com EF ≥ 1,3 · I(n) = I(n−1) × EF
          </p>
        </Principle>
        <Principle icon={<Shuffle className="h-5 w-5" />} title="Intercalação" source="Rohrer & Taylor (2007)">
          <p>
            As perguntas de materiais e tópicos diferentes vêm misturadas, nunca em blocos. Praticar misturado parece mais
            difícil, mas ensina a reconhecer qual conhecimento usar em cada situação — no experimento original, quem praticou
            misturado acertou 63% no teste uma semana depois, contra 20% de quem praticou em blocos.
          </p>
        </Principle>
        <Principle
          icon={<Sparkles className="h-5 w-5" />}
          title="Dificuldade desejável e esforço de compreensão"
          source="Bjork (1994); Auble & Franks (1978)"
        >
          <p>
            A IA é instruída a criar perguntas que exijam esforço — nem triviais, nem impossíveis —, parafraseando o texto em vez
            de copiá-lo. A dificuldade se adapta ao seu desempenho em cada material. Opcionalmente, você pode esconder as
            alternativas até tentar lembrar a resposta sozinho.
          </p>
        </Principle>
        <Principle
          icon={<Layers className="h-5 w-5" />}
          title="Níveis cognitivos (Taxonomia de Bloom revisada)"
          source="Anderson & Krathwohl (2001)"
        >
          <ul className="grid gap-1 sm:grid-cols-2">
            {BLOOM_ORDER.map((l) => (
              <li key={l}>
                <span className="font-medium text-fg">{BLOOM[l].label}:</span> {BLOOM[l].description}
              </li>
            ))}
          </ul>
        </Principle>
        <Principle
          icon={<MessageSquareQuote className="h-5 w-5" />}
          title="Fidelidade ao seu material"
          source="Engenharia de prompt com saída estruturada (JSON)"
        >
          <p>
            A plataforma não traz conteúdo próprio: tudo vem do texto que você envia. Cada pergunta cita o trecho do material que
            sustenta a resposta, e o sistema confere automaticamente se esse trecho existe no texto — perguntas sem respaldo são
            descartadas.
          </p>
        </Principle>
        <Principle
          icon={<ListChecks className="h-5 w-5" />}
          title="Engajamento ativo"
          source="Held & Hein (1963); Woollett & Maguire (2011)"
        >
          <p>
            Só aprende quem age sobre o conteúdo. Estudar de forma ativa e distribuída ao longo de semanas é o que consolida a
            memória de longo prazo.
          </p>
        </Principle>
        <Principle
          icon={<ShieldCheck className="h-5 w-5" />}
          title="Seus dados"
          source="Lei Geral de Proteção de Dados (Lei nº 13.709/2018)"
        >
          <p>
            Na pesquisa, você é identificado apenas por um código de participante. Em “Configurações” você pode exportar ou
            excluir todos os seus dados.
          </p>
        </Principle>
      </div>
    </div>
  );
}
