import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Checkbox, Field, Select } from '@/components/ui/form';
import { Modal } from '@/components/ui/modal';
import { errorMessage, useToast } from '@/components/ui/toast';
import { useCardAction } from '@/lib/queries';

/** Sinalização de problema em uma pergunta (dado útil para avaliar a geração automática). */
export function FlagModal({
  cardId,
  onClose,
  defaultSuspend = true,
}: {
  cardId: string | null;
  onClose: () => void;
  defaultSuspend?: boolean;
}) {
  const [reason, setReason] = useState('');
  const [suspend, setSuspend] = useState(defaultSuspend);
  const action = useCardAction();
  const toast = useToast();
  useEffect(() => {
    setReason('');
    setSuspend(defaultSuspend);
  }, [cardId, defaultSuspend]);

  return (
    <Modal
      open={Boolean(cardId)}
      onClose={onClose}
      title="Sinalizar problema na pergunta"
      description="Perguntas sinalizadas ajudam a avaliar a qualidade da geração automática."
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            Cancelar
          </Button>
          <Button
            loading={action.isPending}
            onClick={() =>
              cardId &&
              action.mutate(
                { id: cardId, action: 'flag', body: { reason: reason || null, suspend } },
                {
                  onSuccess: () => {
                    toast.success('Pergunta sinalizada. Obrigado!');
                    onClose();
                  },
                  onError: (e) => toast.error(errorMessage(e)),
                },
              )
            }
          >
            Sinalizar
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <Field label="O que há de errado?">
          <Select value={reason} onChange={(e) => setReason(e.target.value)}>
            <option value="">Selecione…</option>
            <option>Resposta incorreta</option>
            <option>Pergunta ambígua ou confusa</option>
            <option>Não está no meu material</option>
            <option>Fácil demais / trivial</option>
            <option>Difícil demais</option>
            <option>Pergunta repetida</option>
            <option>Outro problema</option>
          </Select>
        </Field>
        <Checkbox
          checked={suspend}
          onChange={setSuspend}
          label="Suspender a pergunta"
          description="Ela deixa de aparecer nas revisões até ser reativada."
        />
      </div>
    </Modal>
  );
}
