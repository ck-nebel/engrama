import { ClipboardPaste, FileUp, Sparkles, Upload } from 'lucide-react';
import { useRef, useState, type DragEvent } from 'react';
import { useNavigate } from 'react-router';
import {
  GenerationForm,
  defaultGenerationValues,
  suggestedCount,
  validateGeneration,
  type GenerationValues,
} from '@/components/GenerationForm';
import { Button } from '@/components/ui/button';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { Alert, Spinner } from '@/components/ui/feedback';
import { Field, Input, Segmented, Textarea } from '@/components/ui/form';
import { PageHeader } from '@/components/ui/misc';
import { errorMessage, useToast } from '@/components/ui/toast';
import { isStudyBlocked } from '@/lib/access';
import { api } from '@/lib/api';
import { cn, formatNumber } from '@/lib/format';
import { useCreateMaterial, useExtractFile, useMe } from '@/lib/queries';
import type { GenerationJob } from '@/lib/types';

const MAX_CHARS = 150_000;

function countWords(s: string): number {
  return (s.match(/[\p{L}\p{N}]+(?:[-'’][\p{L}\p{N}]+)*/gu) ?? []).length;
}

export function NewMaterialPage() {
  const navigate = useNavigate();
  const toast = useToast();
  const me = useMe();
  const blocked = isStudyBlocked(me.data);
  const create = useCreateMaterial();
  const extract = useExtractFile();
  const fileInput = useRef<HTMLInputElement>(null);

  const [source, setSource] = useState<'paste' | 'file'>('paste');
  const [title, setTitle] = useState('');
  const [subject, setSubject] = useState('');
  const [content, setContent] = useState('');
  const [fileInfo, setFileInfo] = useState<{ filename: string; sourceType: 'pdf' | 'docx' | 'txt' } | null>(null);
  const [dragging, setDragging] = useState(false);
  const [gen, setGen] = useState<GenerationValues>(defaultGenerationValues(8));
  const [countTouched, setCountTouched] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const words = countWords(content);
  const tooShort = content.trim().length > 0 && words < 30;
  const tooLong = content.length > MAX_CHARS;

  const onContentChange = (v: string) => {
    setContent(v);
    if (!countTouched) setGen((g) => ({ ...g, count: suggestedCount(countWords(v)) }));
  };

  const handleFile = (file: File) => {
    setError(null);
    extract.mutate(file, {
      onSuccess: (r) => {
        setFileInfo({ filename: r.filename, sourceType: r.sourceType });
        if (!title.trim()) setTitle(r.suggestedTitle);
        setContent(r.text);
        if (!countTouched) setGen((g) => ({ ...g, count: r.suggestedQuestionCount }));
      },
      onError: (e) => setError(errorMessage(e)),
    });
  };

  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    setDragging(false);
    const f = e.dataTransfer.files?.[0];
    if (f) handleFile(f);
  };

  const submit = async (generate: boolean) => {
    setError(null);
    if (!title.trim()) return setError('Dê um título ao material.');
    if (words < 30) return setError('O texto precisa ter pelo menos 30 palavras.');
    if (tooLong) return setError('O texto é longo demais. Divida-o em partes (por capítulo, por exemplo).');
    if (generate) {
      const v = validateGeneration(gen);
      if (v) return setError(v);
    }
    setSubmitting(true);
    try {
      const res = await create.mutateAsync({
        title: title.trim(),
        subject: subject.trim() || null,
        content,
        sourceType: fileInfo?.sourceType ?? 'text',
        sourceFilename: fileInfo?.filename ?? null,
      });
      if (generate) {
        await api.post<{ job: GenerationJob }>(`/materials/${res.material.id}/generate`, gen);
        toast.success('Material salvo! Gerando as perguntas…');
      } else {
        toast.success('Material salvo.');
      }
      navigate(`/materiais/${res.material.id}`);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div>
      <PageHeader
        title="Novo material"
        description={
          blocked
            ? 'Cole o texto ou envie um arquivo com o conteúdo que você vai estudar.'
            : 'Cole o texto ou envie um arquivo. Você poderá revisar o texto antes de gerar as perguntas.'
        }
      />

      <div className="grid gap-6 xl:grid-cols-[1fr_380px]">
        <Card>
          <CardHeader title="Conteúdo" description="Resumos, apostilas, anotações de aula, capítulos de livro…" />
          <CardBody className="space-y-5">
            <Segmented
              ariaLabel="Origem do conteúdo"
              value={source}
              onChange={setSource}
              options={[
                {
                  value: 'paste',
                  label: (
                    <span className="flex items-center gap-1.5">
                      <ClipboardPaste className="h-4 w-4" /> Colar texto
                    </span>
                  ),
                },
                {
                  value: 'file',
                  label: (
                    <span className="flex items-center gap-1.5">
                      <FileUp className="h-4 w-4" /> Enviar arquivo
                    </span>
                  ),
                },
              ]}
            />

            {source === 'file' && (
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragging(true);
                }}
                onDragLeave={() => setDragging(false)}
                onDrop={onDrop}
                className={cn(
                  'flex flex-col items-center justify-center rounded-2xl border-2 border-dashed px-6 py-10 text-center transition-colors',
                  dragging ? 'border-primary bg-primary-soft' : 'border-line bg-surface-2',
                )}
              >
                {extract.isPending ? (
                  <>
                    <Spinner />
                    <p className="mt-3 text-sm text-muted">Extraindo o texto do arquivo…</p>
                  </>
                ) : (
                  <>
                    <Upload className="h-8 w-8 text-subtle" />
                    <p className="mt-3 text-sm font-medium text-fg">Arraste um arquivo para cá</p>
                    <p className="text-xs text-muted">PDF, DOCX, TXT ou MD — até 10 MB</p>
                    <Button variant="outline" size="sm" className="mt-4" onClick={() => fileInput.current?.click()}>
                      Escolher arquivo
                    </Button>
                    <input
                      ref={fileInput}
                      type="file"
                      accept=".pdf,.docx,.txt,.md"
                      className="sr-only"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) handleFile(f);
                        e.target.value = '';
                      }}
                    />
                  </>
                )}
                {fileInfo && !extract.isPending && (
                  <p className="mt-4 text-xs text-success">
                    Texto extraído de “{fileInfo.filename}”. Revise-o abaixo antes de salvar.
                  </p>
                )}
              </div>
            )}

            <div className="grid gap-4 sm:grid-cols-[1fr_220px]">
              <Field label="Título" htmlFor="title">
                <Input
                  id="title"
                  value={title}
                  maxLength={200}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Ex.: Fotossíntese — capítulo 3"
                />
              </Field>
              <Field label="Disciplina (opcional)" htmlFor="subject">
                <Input
                  id="subject"
                  value={subject}
                  maxLength={80}
                  onChange={(e) => setSubject(e.target.value)}
                  placeholder="Ex.: Biologia"
                />
              </Field>
            </div>

            <Field
              label="Texto"
              htmlFor="content"
              error={tooShort ? 'Texto curto demais: envie pelo menos 30 palavras.' : tooLong ? 'Texto longo demais.' : null}
              hint={
                <span className="tabular">
                  {formatNumber(words)} palavras · {formatNumber(content.length)}/{formatNumber(MAX_CHARS)} caracteres
                </span>
              }
            >
              <Textarea
                id="content"
                rows={16}
                value={content}
                onChange={(e) => onContentChange(e.target.value)}
                placeholder="Cole aqui o conteúdo que você quer aprender…"
              />
            </Field>
            {words > 0 && words < 150 && !tooShort && (
              <Alert tone="info">
                Textos curtos rendem poucas perguntas. Materiais entre 300 e 3.000 palavras funcionam melhor.
              </Alert>
            )}
          </CardBody>
        </Card>

        {blocked ? (
          <div className="space-y-4">
            <Alert tone="info" title="Grupo de controle">
              Envie o material que você vai estudar: o pesquisador o usa para preparar os seus testes. Durante a pesquisa, a
              geração de perguntas fica desativada para o grupo de controle.
            </Alert>
            {error && <Alert tone="danger">{error}</Alert>}
            <Button size="lg" className="w-full" loading={submitting} onClick={() => void submit(false)}>
              Salvar material
            </Button>
          </div>
        ) : (
          <div className="space-y-4">
            <Card>
              <CardHeader
                title="Perguntas"
                description="Como a IA deve montar o seu questionário."
                icon={<Sparkles className="h-5 w-5" />}
              />
              <CardBody>
                <GenerationForm
                  value={gen}
                  onChange={(v) => {
                    if (v.count !== gen.count) setCountTouched(true);
                    setGen(v);
                  }}
                />
              </CardBody>
            </Card>
            {error && <Alert tone="danger">{error}</Alert>}
            <div className="flex flex-col gap-2">
              <Button size="lg" icon={<Sparkles className="h-4 w-4" />} loading={submitting} onClick={() => void submit(true)}>
                Salvar e gerar perguntas
              </Button>
              <Button variant="ghost" disabled={submitting} onClick={() => void submit(false)}>
                Salvar sem gerar agora
              </Button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
