import { Moon, Sun } from 'lucide-react';
import { cn } from '@/lib/format';
import { useTheme } from '@/lib/theme';

/** Botão de um clique para ligar/desligar o modo noturno (fica no topo das telas). */
export function ThemeToggle({ className }: { className?: string }) {
  const { resolved, toggle } = useTheme();
  const night = resolved === 'dark';
  return (
    <button
      type="button"
      onClick={toggle}
      aria-label="Modo noturno"
      aria-pressed={night}
      title={night ? 'Desativar o modo noturno' : 'Ativar o modo noturno'}
      className={cn(
        'inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-muted transition-colors hover:bg-surface-2 hover:text-fg',
        className,
      )}
    >
      {night ? <Sun className="h-5 w-5" aria-hidden /> : <Moon className="h-5 w-5" aria-hidden />}
    </button>
  );
}
