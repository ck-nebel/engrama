import { Link } from 'react-router';
import { Logo } from '@/components/layout/AppLayout';

/**
 * Modelo de Termo de Consentimento Livre e Esclarecido (TCLE) e política de
 * privacidade. ATENÇÃO: é um MODELO — deve ser revisado pelo pesquisador
 * responsável, pelo orientador e, se aplicável, aprovado pelo Comitê de Ética
 * em Pesquisa (Plataforma Brasil) antes do recrutamento de participantes.
 */
export function TermsPage() {
  return (
    <div className="min-h-screen bg-bg px-4 py-10">
      <article className="mx-auto max-w-3xl rounded-2xl border border-line bg-surface p-6 shadow-card sm:p-10">
        <Logo />
        <h1 className="mt-8 text-2xl font-semibold tracking-tight">Termo de consentimento e política de privacidade</h1>
        <p className="mt-2 text-sm text-muted">Versão 1.0 — modelo a ser ajustado pelo pesquisador responsável.</p>

        <div className="mt-8 space-y-6 text-[15px] leading-relaxed text-fg">
          <section>
            <h2 className="mb-2 text-lg font-semibold">1. Sobre a pesquisa</h2>
            <p>
              Esta plataforma faz parte do Projeto de Graduação “Aprendizagem potencializada por Inteligência Artificial:
              desenvolvimento de uma plataforma web baseada em prática de recuperação e repetição espaçada”, desenvolvido na
              Faculdade de Tecnologia de Itapetininga. O objetivo é avaliar se a geração automática de questionários e o
              agendamento de revisões ajudam a reter o conteúdo estudado.
            </p>
          </section>
          <section>
            <h2 className="mb-2 text-lg font-semibold">2. O que acontece se você participar</h2>
            <p>
              Você poderá enviar seus materiais de estudo, responder às perguntas geradas e, se convidado, responder a testes de
              retenção e a um questionário de usabilidade (SUS). A participação é voluntária: você pode desistir a qualquer
              momento, sem prejuízo, e excluir sua conta e todos os seus dados em “Configurações”.
            </p>
            <p className="mt-3">
              Durante a pesquisa, você poderá fazer parte de um de dois grupos: o grupo que estuda com a plataforma (experimental)
              ou o grupo que estuda com os seus métodos habituais e usa a plataforma apenas para responder aos testes (controle).
              Ao final do estudo, os participantes do grupo de controle poderão usar a plataforma normalmente.
            </p>
          </section>
          <section>
            <h2 className="mb-2 text-lg font-semibold">3. Dados coletados</h2>
            <ul className="list-disc space-y-1 pl-5">
              <li>Nome e e-mail (apenas para acesso à conta).</li>
              <li>Os materiais que você enviar e as perguntas geradas a partir deles.</li>
              <li>Registros de uso: respostas, acertos, tempo de resposta, notas de autoavaliação e datas das revisões.</li>
              <li>Respostas aos questionários de pesquisa.</li>
            </ul>
          </section>
          <section>
            <h2 className="mb-2 text-lg font-semibold">4. Como os dados são usados e protegidos</h2>
            <p>
              Nas análises e publicações, você é identificado apenas por um código de participante (ex.: P-7F3KQ), nunca pelo nome
              ou e-mail. Os textos enviados são processados por um serviço de inteligência artificial contratado pelo pesquisador
              para gerar as perguntas; não envie conteúdo com dados pessoais sensíveis. Os dados ficam armazenados em serviços de
              hospedagem contratados pelo pesquisador [informe onde, por exemplo: servidores nos Estados Unidos]. Eles são
              tratados conforme a Lei Geral de Proteção de Dados (Lei nº 13.709/2018) e usados apenas para os fins desta pesquisa.
            </p>
          </section>
          <section>
            <h2 className="mb-2 text-lg font-semibold">5. Riscos e benefícios</h2>
            <p>
              Os riscos são mínimos (por exemplo, cansaço ou desconforto ao responder perguntas). O benefício esperado é o acesso
              a uma ferramenta de estudo baseada em evidências científicas sobre memória e aprendizagem.
            </p>
          </section>
          <section>
            <h2 className="mb-2 text-lg font-semibold">6. Seus direitos</h2>
            <p>
              Você pode acessar, exportar ou excluir seus dados a qualquer momento em “Configurações”. Dúvidas podem ser enviadas
              ao pesquisador responsável [inserir nome e contato] ou ao orientador [inserir nome e contato].
            </p>
          </section>
        </div>
        <div className="mt-10 border-t border-line pt-6 text-sm">
          <Link to="/cadastro" className="font-semibold text-primary hover:underline">
            Voltar ao cadastro
          </Link>
        </div>
      </article>
    </div>
  );
}
