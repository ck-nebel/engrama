import { useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router';
import { errorMessage, useToast } from '@/components/ui/toast';
import { useStartSession } from '@/lib/queries';
import type { SessionQueue } from '@/lib/types';

/** Inicia uma sessão e abre a tela de estudo (a fila já fica em cache). */
export function useBeginSession() {
  const start = useStartSession();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const toast = useToast();

  const begin = (body: { mode?: 'scheduled' | 'practice'; materialIds?: string[]; limit?: number } = {}) => {
    start.mutate(body, {
      onSuccess: (res) => {
        if (!res.session || res.cards.length === 0) {
          toast.info(
            body.mode === 'practice'
              ? 'Não há perguntas para praticar. Adicione um material primeiro.'
              : 'Nada para revisar agora. Volte mais tarde ou faça uma prática livre.',
          );
          return;
        }
        qc.setQueryData<SessionQueue>(['session-queue', res.session.id], {
          session: res.session,
          answered: 0,
          passed: 0,
          cards: res.cards,
        });
        navigate(`/estudar/sessao/${res.session.id}`);
      },
      onError: (e) => toast.error(errorMessage(e)),
    });
  };

  return { begin, isPending: start.isPending };
}
