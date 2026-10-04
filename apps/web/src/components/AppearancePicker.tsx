import { Monitor, Moon, Sun } from 'lucide-react';
import type { ReactNode } from 'react';
import { cn } from '@/lib/format';
import { THEME_OPTIONS, useTheme, type ThemePreference } from '@/lib/theme';

const ICONS: Record<ThemePreference, ReactNode> = {
  light: <Sun className="h-4 w-4" aria-hidden />,
  dark: <Moon className="h-4 w-4" aria-hidden />,
  system: <Monitor className="h-4 w-4" aria-hidden />,
};

/** Cores fixas da miniatura (mostram cada tema independentemente do tema atual). */
const PREVIEW = {
  light: { bg: '#f5f5fa', surface: '#ffffff', line: '#e2e2ec', text: '#c9c9d6', accent: '#4f46e5' },
  dark: { bg: '#0c0c16', surface: '#15152a', line: '#2a2a48', text: '#3a3a5c', accent: '#8b85ff' },
};

function Mini({ theme }: { theme: 'light' | 'dark' }) {
  const c = PREVIEW[theme];
  return (
    <div className="flex h-full w-full gap-1.5 p-2" style={{ background: c.bg }}>
      <div className="w-1/4 rounded-md" style={{ background: c.surface, border: `1px solid ${c.line}` }} />
      <div className="flex flex-1 flex-col gap-1.5">
        <div className="h-2 w-2/3 rounded-full" style={{ background: c.text }} />
        <div className="flex-1 rounded-md p-1.5" style={{ background: c.surface, border: `1px solid ${c.line}` }}>
          <div className="h-1.5 w-1/2 rounded-full" style={{ background: c.text }} />
          <div className="mt-1.5 h-2.5 w-2/5 rounded" style={{ background: c.accent }} />
        </div>
      </div>
    </div>
  );
}

function Preview({ value }: { value: ThemePreference }) {
  return (
    <div className="relative h-20 overflow-hidden rounded-lg border border-line" aria-hidden>
      {value === 'system' ? (
        <>
          <Mini theme="light" />
          <div className="absolute inset-0" style={{ clipPath: 'polygon(100% 0, 100% 100%, 0 100%)' }}>
            <Mini theme="dark" />
          </div>
        </>
      ) : (
        <Mini theme={value} />
      )}
    </div>
  );
}

/** Escolha da aparência (claro, noturno ou automático) com miniaturas de cada tema. */
export function AppearancePicker() {
  const { preference, setPreference } = useTheme();
  return (
    <fieldset>
      <legend className="sr-only">Aparência</legend>
      <div className="grid gap-3 sm:grid-cols-3">
        {THEME_OPTIONS.map((o) => (
          <label
            key={o.value}
            className={cn(
              'cursor-pointer rounded-xl border p-2.5 transition-colors has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring',
              preference === o.value ? 'border-primary bg-primary-soft/40' : 'border-line hover:border-primary/40',
            )}
          >
            <input
              type="radio"
              name="aparencia"
              value={o.value}
              checked={preference === o.value}
              onChange={() => setPreference(o.value)}
              className="sr-only"
            />
            <Preview value={o.value} />
            <div className="mt-2.5 flex items-center gap-1.5 text-sm font-medium text-fg">
              {ICONS[o.value]}
              {o.label}
            </div>
            <div className="mt-0.5 text-xs text-muted">{o.description}</div>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
