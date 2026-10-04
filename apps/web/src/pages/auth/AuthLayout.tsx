import { Brain, CalendarClock, Shuffle } from 'lucide-react';
import type { ReactNode } from 'react';
import { Logo } from '@/components/layout/AppLayout';
import { ThemeToggle } from '@/components/ThemeToggle';

const pillars = [
  {
    icon: <Brain className="h-5 w-5" />,
    title: 'Prática de recuperação',
    text: 'Seu material vira perguntas que obrigam você a lembrar — não apenas reler.',
  },
  {
    icon: <CalendarClock className="h-5 w-5" />,
    title: 'Repetição espaçada',
    text: 'O algoritmo SM-2 agenda cada revisão no momento certo para você não esquecer.',
  },
  {
    icon: <Shuffle className="h-5 w-5" />,
    title: 'Intercalação',
    text: 'Conteúdos misturados em cada sessão, como mostram os estudos de Rohrer e Taylor.',
  },
];

export function AuthLayout({ title, subtitle, children }: { title: string; subtitle?: ReactNode; children: ReactNode }) {
  return (
    <div className="min-h-screen lg:grid lg:grid-cols-[1.05fr_1fr]">
      <div className="relative hidden overflow-hidden bg-[#1e1b4b] p-12 text-white lg:flex lg:flex-col">
        <div
          className="pointer-events-none absolute -right-24 -top-24 h-96 w-96 rounded-full opacity-40 blur-3xl"
          style={{ background: 'radial-gradient(circle, #6366f1, transparent 70%)' }}
        />
        <div
          className="pointer-events-none absolute -bottom-32 -left-16 h-96 w-96 rounded-full opacity-30 blur-3xl"
          style={{ background: 'radial-gradient(circle, #2a78d6, transparent 70%)' }}
        />
        <div className="relative flex items-center gap-2.5">
          <svg viewBox="0 0 64 64" className="h-9 w-9" aria-hidden>
            <rect width="64" height="64" rx="16" fill="#ffffff" />
            <path d="M20 42c0-9 5-14 12-14s12 5 12 14" fill="none" stroke="#4f46e5" strokeWidth="5" strokeLinecap="round" />
            <circle cx="32" cy="20" r="6" fill="#4f46e5" />
            <circle cx="20" cy="42" r="4" fill="#818cf8" />
            <circle cx="44" cy="42" r="4" fill="#818cf8" />
          </svg>
          <span className="text-xl font-semibold tracking-tight">Engrama</span>
        </div>
        <div className="relative mt-auto max-w-lg">
          <h2 className="text-4xl font-semibold leading-tight tracking-tight">
            Transforme o seu material de estudo em prática ativa.
          </h2>
          <p className="mt-4 text-lg text-indigo-100/80">
            A inteligência artificial cria as perguntas. A ciência da memória decide quando revisar.
          </p>
          <ul className="mt-10 space-y-5">
            {pillars.map((p) => (
              <li key={p.title} className="flex gap-4">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white/10 text-indigo-100">
                  {p.icon}
                </div>
                <div>
                  <div className="font-semibold">{p.title}</div>
                  <div className="text-sm text-indigo-100/75">{p.text}</div>
                </div>
              </li>
            ))}
          </ul>
        </div>
        <p className="relative mt-12 text-xs text-indigo-100/60">
          Projeto de Graduação — Fatec Itapetininga · Análise e Desenvolvimento de Sistemas
        </p>
      </div>
      <div className="relative flex min-h-screen items-center justify-center px-4 py-10 sm:px-8">
        <ThemeToggle className="absolute right-4 top-4" />
        <div className="w-full max-w-md">
          <Logo className="mb-8 lg:hidden" />
          <h1 className="text-2xl font-semibold tracking-tight text-fg">{title}</h1>
          {subtitle && <p className="mt-1 text-sm text-muted">{subtitle}</p>}
          <div className="mt-8">{children}</div>
        </div>
      </div>
    </div>
  );
}
