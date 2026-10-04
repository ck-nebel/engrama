import { useEffect, useId, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router';
import { Button } from '@/components/ui/button';
import { Alert } from '@/components/ui/feedback';
import { Field, Input, Select, Textarea } from '@/components/ui/form';
import { Modal } from '@/components/ui/modal';
import { errorMessage, useToast } from '@/components/ui/toast';
import { useCreateGroup, useUpdateGroup } from '@/lib/queries';
import type { GroupInfo } from '@/lib/types';
import { SharingNotice, weeklyGoalLabel } from './shared';

const GOAL_OPTIONS = [1, 2, 3, 4, 5, 6, 7];

/** Criação de um grupo de estudo (sem `group`) ou edição, pelo responsável. */
export function GroupFormModal({ open, onClose, group }: { open: boolean; onClose: () => void; group?: GroupInfo }) {
  const formId = useId();
  const nameId = useId();
  const descriptionId = useId();
  const goalId = useId();
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [goal, setGoal] = useState(4);
  const [error, setError] = useState<string | null>(null);
  const create = useCreateGroup();
  const update = useUpdateGroup(group?.id ?? '');
  const toast = useToast();
  const navigate = useNavigate();

  useEffect(() => {
    if (!open) return;
    setName(group?.name ?? '');
    setDescription(group?.description ?? '');
    setGoal(group?.weeklyGoalDays ?? 4);
    setError(null);
  }, [open, group]);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    const body = { name: name.trim(), description: description.trim() || null, weeklyGoalDays: goal };
    if (body.name.length < 3) return setError('Dê ao grupo um nome com pelo menos 3 caracteres.');
    const onError = (err: unknown) => setError(errorMessage(err));
    if (group) {
      update.mutate(body, {
        onSuccess: () => {
          toast.success('Grupo atualizado.');
          onClose();
        },
        onError,
      });
    } else {
      create.mutate(body, {
        onSuccess: (r) => {
          toast.success('Grupo criado! Agora é só enviar o código de convite aos colegas.');
          onClose();
          navigate(`/grupos/${r.group.id}`);
        },
        onError,
      });
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={group ? 'Editar grupo' : 'Criar grupo de estudo'}
      description={
        group ? undefined : 'Você será o responsável pelo grupo: poderá editá-lo, trocar o código de convite e remover membros.'
      }
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            Cancelar
          </Button>
          <Button type="submit" form={formId} loading={create.isPending || update.isPending}>
            {group ? 'Salvar' : 'Criar grupo'}
          </Button>
        </>
      }
    >
      <form id={formId} onSubmit={submit} className="space-y-4" noValidate>
        <Field label="Nome do grupo" htmlFor={nameId} hint="De 3 a 80 caracteres.">
          <Input
            id={nameId}
            value={name}
            maxLength={80}
            autoComplete="off"
            onChange={(e) => setName(e.target.value)}
            placeholder="Ex.: Turma de ADS — 3º semestre"
          />
        </Field>
        <Field label="Descrição (opcional)" htmlFor={descriptionId} hint={`${description.length}/300 caracteres`}>
          <Textarea
            id={descriptionId}
            rows={3}
            maxLength={300}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Ex.: Revisões para a prova de Banco de Dados."
          />
        </Field>
        <Field
          label="Meta semanal"
          htmlFor={goalId}
          hint="Em quantos dias da semana cada membro pretende estudar. Estudar um pouco em vários dias rende mais do que estudar tudo de uma vez."
        >
          <Select id={goalId} value={goal} onChange={(e) => setGoal(Number(e.target.value))}>
            {GOAL_OPTIONS.map((d) => (
              <option key={d} value={d}>
                {d === 7 ? 'Todos os dias' : weeklyGoalLabel(d)}
              </option>
            ))}
          </Select>
        </Field>
        {!group && <SharingNotice />}
        {error && <Alert tone="danger">{error}</Alert>}
      </form>
    </Modal>
  );
}
