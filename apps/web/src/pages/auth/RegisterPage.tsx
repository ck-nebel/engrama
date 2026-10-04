import { useState, type FormEvent } from 'react';
import { Link, Navigate, useNavigate } from 'react-router';
import { Button } from '@/components/ui/button';
import { Alert } from '@/components/ui/feedback';
import { Checkbox, Field, Input, Select } from '@/components/ui/form';
import { errorMessage } from '@/components/ui/toast';
import { COURSE_MODALITY } from '@/lib/constants';
import { useAuthConfig, useMe, useRegister } from '@/lib/queries';
import type { CourseModality } from '@/lib/types';
import { AuthLayout } from './AuthLayout';

export function RegisterPage() {
  const me = useMe();
  const config = useAuthConfig();
  const register = useRegister();
  const navigate = useNavigate();
  const [form, setForm] = useState({ name: '', email: '', password: '', inviteCode: '' });
  const [modality, setModality] = useState<CourseModality | ''>('');
  const [consent, setConsent] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);

  if (me.data) return <Navigate to="/" replace />;

  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setForm((f) => ({ ...f, [k]: e.target.value }));

  const submit = (e: FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    if (form.password.length < 8) return setLocalError('A senha deve ter pelo menos 8 caracteres.');
    if (!consent) return setLocalError('Para continuar, leia e aceite o termo de consentimento.');
    let timezone: string | undefined;
    try {
      timezone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    } catch {
      timezone = undefined;
    }
    register.mutate(
      { ...form, inviteCode: form.inviteCode || undefined, consent, timezone, courseModality: modality || undefined },
      { onSuccess: () => navigate('/', { replace: true }) },
    );
  };

  if (config.data && !config.data.registrationOpen) {
    return (
      <AuthLayout title="Cadastro fechado">
        <Alert tone="info">O cadastro de novos participantes está encerrado no momento.</Alert>
        <p className="mt-6 text-center text-sm">
          <Link to="/entrar" className="font-semibold text-primary hover:underline">
            Voltar para o login
          </Link>
        </p>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout title="Criar conta" subtitle="Leva menos de um minuto.">
      <form onSubmit={submit} className="space-y-4" noValidate>
        {(localError || register.error) && <Alert tone="danger">{localError ?? errorMessage(register.error)}</Alert>}
        <Field label="Nome" htmlFor="name">
          <Input id="name" autoComplete="name" required value={form.name} onChange={set('name')} />
        </Field>
        <Field label="E-mail" htmlFor="email">
          <Input id="email" type="email" autoComplete="email" required value={form.email} onChange={set('email')} />
        </Field>
        <Field label="Senha" htmlFor="password" hint="Pelo menos 8 caracteres.">
          <Input
            id="password"
            type="password"
            autoComplete="new-password"
            required
            value={form.password}
            onChange={set('password')}
          />
        </Field>
        <Field
          label="Modalidade do seu curso"
          htmlFor="modality"
          hint="Opcional. Ajuda a pesquisa a comparar estudantes presenciais e a distância."
        >
          <Select id="modality" value={modality} onChange={(e) => setModality(e.target.value as CourseModality | '')}>
            <option value="">Prefiro não informar</option>
            {Object.entries(COURSE_MODALITY).map(([v, m]) => (
              <option key={v} value={v}>
                {m.label}
              </option>
            ))}
          </Select>
        </Field>
        {config.data?.inviteRequired && (
          <Field label="Código de convite" htmlFor="invite" hint="Fornecido pelo pesquisador responsável.">
            <Input id="invite" required value={form.inviteCode} onChange={set('inviteCode')} />
          </Field>
        )}
        <div className="rounded-xl border border-line bg-surface-2 p-3">
          <Checkbox
            checked={consent}
            onChange={setConsent}
            label={
              <>
                Li e aceito o{' '}
                <Link to="/termos" target="_blank" className="text-primary underline">
                  termo de consentimento e a política de privacidade
                </Link>
              </>
            }
            description="Seus dados de uso podem ser analisados de forma pseudonimizada, sem identificação pessoal, para fins de pesquisa acadêmica."
          />
        </div>
        <Button type="submit" className="w-full" size="lg" loading={register.isPending}>
          Criar conta
        </Button>
      </form>
      <p className="mt-6 text-center text-sm text-muted">
        Já tem conta?{' '}
        <Link to="/entrar" className="font-semibold text-primary hover:underline">
          Entrar
        </Link>
      </p>
    </AuthLayout>
  );
}
