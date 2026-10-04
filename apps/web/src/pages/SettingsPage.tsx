import { Download, KeyRound, Palette, ShieldCheck, SlidersHorizontal, Trash2, UserRound } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router';
import { AppearancePicker } from '@/components/AppearancePicker';
import { Badge } from '@/components/ui/badge';
import { Button, buttonClasses } from '@/components/ui/button';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { Alert, PageLoader } from '@/components/ui/feedback';
import { Field, Input, Select, Switch } from '@/components/ui/form';
import { DefinitionList, PageHeader } from '@/components/ui/misc';
import { Modal } from '@/components/ui/modal';
import { errorMessage, useToast } from '@/components/ui/toast';
import { COURSE_MODALITY } from '@/lib/constants';
import { formatDate } from '@/lib/format';
import { useChangePassword, useDeleteAccount, useMe, useUpdateMe } from '@/lib/queries';
import type { CourseModality } from '@/lib/types';

const TIMEZONE_LABELS: Record<string, string> = {
  'America/Sao_Paulo': 'Brasília (UTC−3)',
  'America/Fortaleza': 'Fortaleza (UTC−3)',
  'America/Recife': 'Recife (UTC−3)',
  'America/Belem': 'Belém (UTC−3)',
  'America/Manaus': 'Manaus (UTC−4)',
  'America/Cuiaba': 'Cuiabá (UTC−4)',
  'America/Porto_Velho': 'Porto Velho (UTC−4)',
  'America/Rio_Branco': 'Rio Branco (UTC−5)',
  'America/Noronha': 'Fernando de Noronha (UTC−2)',
};
const COMMON_TIMEZONES = Object.keys(TIMEZONE_LABELS);

export function SettingsPage() {
  const me = useMe();
  const update = useUpdateMe();
  const changePassword = useChangePassword();
  const del = useDeleteAccount();
  const toast = useToast();
  const navigate = useNavigate();

  const [name, setName] = useState('');
  const [prefs, setPrefs] = useState({
    newCardsPerDay: 20,
    maxReviewsPerDay: 200,
    dayStartHour: 4,
    timezone: 'America/Sao_Paulo',
    hideOptionsFirst: false,
  });
  const [pw, setPw] = useState({ currentPassword: '', newPassword: '' });
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deletePw, setDeletePw] = useState('');

  useEffect(() => {
    if (!me.data) return;
    setName(me.data.name);
    setPrefs({
      newCardsPerDay: me.data.newCardsPerDay,
      maxReviewsPerDay: me.data.maxReviewsPerDay,
      dayStartHour: me.data.dayStartHour,
      timezone: me.data.timezone,
      hideOptionsFirst: me.data.hideOptionsFirst,
    });
  }, [me.data]);

  const timezones = useMemo(() => {
    const set = new Set(COMMON_TIMEZONES);
    if (me.data) set.add(me.data.timezone);
    return [...set];
  }, [me.data]);

  if (!me.data) return <PageLoader />;
  const u = me.data;

  const save = (body: Parameters<typeof update.mutate>[0], msg = 'Preferências salvas.') =>
    update.mutate(body, { onSuccess: () => toast.success(msg), onError: (e) => toast.error(errorMessage(e)) });

  return (
    <div className="space-y-6">
      <PageHeader title="Configurações" />

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader title="Perfil" icon={<UserRound className="h-5 w-5" />} />
          <CardBody className="space-y-5">
            <DefinitionList
              items={[
                { label: 'E-mail', value: u.email },
                { label: 'Código de participante', value: <Badge tone="primary">{u.participantCode}</Badge> },
                {
                  label: 'Grupo na pesquisa',
                  value:
                    u.studyGroup === 'experimental' ? 'Experimental' : u.studyGroup === 'control' ? 'Controle' : 'Não definido',
                },
                { label: 'Conta criada em', value: formatDate(u.createdAt) },
              ]}
            />
            <form
              className="flex items-end gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                save({ name }, 'Nome atualizado.');
              }}
            >
              <Field label="Nome" className="flex-1">
                <Input value={name} onChange={(e) => setName(e.target.value)} />
              </Field>
              <Button type="submit" variant="outline" disabled={name.trim() === u.name || name.trim().length < 2}>
                Salvar
              </Button>
            </form>
            <Field
              label="Modalidade do curso"
              htmlFor="course-modality"
              hint="Opcional. Usada apenas para comparar estudantes presenciais e a distância na pesquisa."
            >
              <Select
                id="course-modality"
                value={u.courseModality ?? ''}
                disabled={update.isPending}
                onChange={(e) =>
                  save({ courseModality: (e.target.value || null) as CourseModality | null }, 'Modalidade atualizada.')
                }
              >
                <option value="">Prefiro não informar</option>
                {Object.entries(COURSE_MODALITY).map(([v, m]) => (
                  <option key={v} value={v}>
                    {m.label}
                  </option>
                ))}
              </Select>
            </Field>
          </CardBody>
        </Card>

        <Card>
          <CardHeader
            title="Estudo"
            description="Limites diários e comportamento das sessões"
            icon={<SlidersHorizontal className="h-5 w-5" />}
          />
          <CardBody className="space-y-5">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Perguntas novas por dia" hint="Quantas perguntas inéditas entram por dia.">
                <Input
                  type="number"
                  min={0}
                  max={500}
                  value={prefs.newCardsPerDay}
                  onChange={(e) => setPrefs({ ...prefs, newCardsPerDay: Number(e.target.value) })}
                />
              </Field>
              <Field label="Revisões por dia (máximo)" hint="Evita sessões longas demais.">
                <Input
                  type="number"
                  min={10}
                  max={2000}
                  value={prefs.maxReviewsPerDay}
                  onChange={(e) => setPrefs({ ...prefs, maxReviewsPerDay: Number(e.target.value) })}
                />
              </Field>
              <Field label="O dia de estudo começa às" hint="Revisões feitas de madrugada contam para o dia anterior.">
                <Select value={prefs.dayStartHour} onChange={(e) => setPrefs({ ...prefs, dayStartHour: Number(e.target.value) })}>
                  {Array.from({ length: 13 }, (_, h) => (
                    <option key={h} value={h}>
                      {String(h).padStart(2, '0')}:00
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Fuso horário">
                <Select value={prefs.timezone} onChange={(e) => setPrefs({ ...prefs, timezone: e.target.value })}>
                  {timezones.map((tz) => (
                    <option key={tz} value={tz}>
                      {TIMEZONE_LABELS[tz] ?? tz}
                    </option>
                  ))}
                </Select>
              </Field>
            </div>
            <Switch
              checked={prefs.hideOptionsFirst}
              onChange={(v) => setPrefs({ ...prefs, hideOptionsFirst: v })}
              label="Tentar lembrar antes de ver as alternativas"
              description="Na múltipla escolha, as alternativas ficam ocultas até você pedir. Mais esforço, mais memória."
            />
            <Button
              loading={update.isPending}
              onClick={() => save(prefs)}
              disabled={prefs.newCardsPerDay < 0 || prefs.maxReviewsPerDay < 10}
            >
              Salvar preferências
            </Button>
          </CardBody>
        </Card>

        <Card>
          <CardHeader
            title="Aparência"
            description="O modo noturno também pode ser ligado pelo botão da lua, no topo das telas."
            icon={<Palette className="h-5 w-5" />}
          />
          <CardBody>
            <AppearancePicker />
          </CardBody>
        </Card>

        <Card>
          <CardHeader title="Senha" icon={<KeyRound className="h-5 w-5" />} />
          <CardBody>
            <form
              className="space-y-4"
              onSubmit={(e) => {
                e.preventDefault();
                changePassword.mutate(pw, {
                  onSuccess: () => {
                    toast.success('Senha alterada.');
                    setPw({ currentPassword: '', newPassword: '' });
                  },
                  onError: (err) => toast.error(errorMessage(err)),
                });
              }}
            >
              <Field label="Senha atual">
                <Input
                  type="password"
                  autoComplete="current-password"
                  value={pw.currentPassword}
                  onChange={(e) => setPw({ ...pw, currentPassword: e.target.value })}
                />
              </Field>
              <Field label="Nova senha" hint="Pelo menos 8 caracteres.">
                <Input
                  type="password"
                  autoComplete="new-password"
                  value={pw.newPassword}
                  onChange={(e) => setPw({ ...pw, newPassword: e.target.value })}
                />
              </Field>
              <Button
                type="submit"
                variant="outline"
                loading={changePassword.isPending}
                disabled={!pw.currentPassword || pw.newPassword.length < 8}
              >
                Alterar senha
              </Button>
            </form>
          </CardBody>
        </Card>
      </div>

      <Card>
        <CardHeader
          title="Seus dados"
          description="Direitos garantidos pela Lei Geral de Proteção de Dados (LGPD)"
          icon={<ShieldCheck className="h-5 w-5" />}
        />
        <CardBody className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <p className="max-w-xl text-sm text-muted">
            Baixe uma cópia de tudo o que você registrou na plataforma (materiais, perguntas, respostas e questionários) ou exclua
            sua conta definitivamente.
          </p>
          <div className="flex flex-wrap gap-2">
            <a href="/api/me/export" download className={buttonClasses('outline', 'md')}>
              <Download className="h-4 w-4" /> Exportar meus dados
            </a>
            <Button variant="danger" icon={<Trash2 className="h-4 w-4" />} onClick={() => setDeleteOpen(true)}>
              Excluir conta
            </Button>
          </div>
        </CardBody>
      </Card>

      <Modal
        open={deleteOpen}
        onClose={() => setDeleteOpen(false)}
        title="Excluir sua conta?"
        size="sm"
        footer={
          <>
            <Button variant="outline" onClick={() => setDeleteOpen(false)}>
              Cancelar
            </Button>
            <Button
              variant="danger"
              loading={del.isPending}
              disabled={!deletePw}
              onClick={() =>
                del.mutate(deletePw, {
                  onSuccess: () => navigate('/entrar', { replace: true }),
                  onError: (e) => toast.error(errorMessage(e)),
                })
              }
            >
              Excluir definitivamente
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <Alert tone="danger">
            Todos os seus materiais, perguntas e o histórico de estudo serão apagados. Isso não pode ser desfeito.
          </Alert>
          <Field label="Confirme com sua senha">
            <Input
              type="password"
              value={deletePw}
              onChange={(e) => setDeletePw(e.target.value)}
              autoComplete="current-password"
            />
          </Field>
        </div>
      </Modal>
    </div>
  );
}
