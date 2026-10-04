# Engrama

Plataforma web de aprendizagem ativa: transforma o material de estudo do próprio estudante em perguntas geradas por IA e agenda as revisões com **repetição espaçada (SM-2)** e **prática intercalada**.

Protótipo desenvolvido para o Trabalho de Graduação _“Aprendizagem potencializada por IA: desenvolvimento de uma plataforma web baseada em prática de recuperação e repetição espaçada”_, de **Erick Pereira Camargo** (FATEC Itapetininga, 2026), com orientação do Prof. Dr. Deivison Shindi Takatu e coorientação do Prof. Dr. Marcelo dos Santos Silvério.

> O nome vem de _engrama_: o traço físico que uma memória deixa no cérebro.

![Painel inicial do estudante](docs/img/painel.png)

## Sumário

- [O que a plataforma faz](#o-que-a-plataforma-faz)
- [Do projeto à implementação](#do-projeto-à-implementação)
- [Início rápido](#início-rápido)
- [Configurar a IA](#configurar-a-ia)
- [Testes](#testes)
- [Estrutura do projeto](#estrutura-do-projeto)
- [Documentação](#documentação)
- [Limitações e próximos passos](#limitações-e-próximos-passos)

## O que a plataforma faz

**Para o estudante**

1. **Envia o material**: cola o texto ou envia um arquivo PDF, DOCX, TXT ou Markdown (até 150 mil caracteres por material). O texto extraído pode ser revisado antes de salvar.
2. **A IA gera as perguntas**: múltipla escolha, verdadeiro/falso e resposta curta, distribuídas pelos seis níveis da Taxonomia de Bloom revisada. Cada pergunta traz a resposta, uma explicação e o **trecho do material** que a fundamenta; perguntas cujo trecho não é encontrado no texto são descartadas automaticamente. A dificuldade pode ser escolhida ou ficar em “automática” (adapta-se ao desempenho do estudante naquele material).
3. **Estuda em sessões de recuperação ativa**: a pergunta aparece sem a resposta; o estudante tenta lembrar, recebe correção e feedback imediatos (respostas abertas são corrigidas pela IA) e confirma uma nota de 0 a 5, já sugerida pela plataforma a partir do acerto e do tempo de resposta. A nota alimenta o SM-2, que agenda a próxima revisão. Perguntas com nota abaixo de 4 voltam mais adiante na mesma sessão.
4. **Revisa de forma intercalada**: a fila de cada sessão alterna materiais e tópicos, sem blocos do mesmo assunto.
5. **Acompanha o calendário e o progresso**: revisões previstas por dia, sequência de estudo, retenção estimada, acertos por nível de Bloom, dificuldade e tipo de pergunta, evolução dos intervalos e calibração da estimativa de retenção.
6. **Estuda em grupo** (opcional): cria um grupo de estudo ou entra em um com o código de convite. O grupo combina uma meta de dias de estudo por semana e cada membro acompanha o progresso coletivo e um resumo da atividade dos colegas (dias com estudo na semana, revisões, acertos e sequência — nunca as respostas). Os membros também compartilham materiais: quem importa recebe uma cópia do texto e das perguntas, com o agendamento do SM-2 começando do zero. A proposta é cooperativa: não há ranking, e sim uma meta comum.

Também é possível editar, suspender, sinalizar ou criar perguntas manualmente, praticar livremente sem alterar o agendamento, ajustar limites diários e o horário de início do “dia de estudo”, usar o **modo noturno** (botão da lua no topo das telas ou em Configurações → Aparência), estudar pelo celular e pelo teclado (1–4 ou A–D escolhem a alternativa, V/F no verdadeiro/falso, Enter confirma, 0–5 dá a nota). O participante pode baixar todos os seus dados ou excluir a conta (LGPD).

**Para a pesquisa (validação do protótipo)**

- **Painel da pesquisa**: participantes com código pseudonimizado, grupos experimental e controle, modalidade do curso (presencial ou EAD, informada opcionalmente pelo estudante no cadastro ou nas configurações), cadastro por código de convite e encerramento do recrutamento.
- **Testes de retenção pré e pós**: gerados a partir do material do participante (ou de um texto colado), revisados e editados pelo pesquisador, sem revelar o gabarito ao participante; a correção das respostas abertas pode ser ajustada manualmente.
- **Questionário SUS** (System Usability Scale) dentro da plataforma.
- **Avaliação das perguntas por especialistas** (papel “avaliador”): relevância, fidelidade ao texto, clareza, adequação da dificuldade e concordância com o nível de Bloom, com medida de concordância entre avaliadores.
- **Logs automáticos** de cada resposta (acerto, tempo, nota, intervalos antes/depois, atraso em relação ao agendamento, retenção prevista) e de cada geração (modelo, tokens, latência, perguntas descartadas e motivos).
- **Exportação em CSV** (nove conjuntos, descritos no [dicionário de dados](docs/dicionario-de-dados.md)) e **script de análise estatística** em Python ([research/](research/README.md)), com teste t pareado/Wilcoxon, t de Welch/Mann-Whitney, ANCOVA, SUS, kappa ponderado e escore de Brier.

### Telas

<table>
  <tr>
    <td width="50%"><img src="docs/img/sessao-pergunta.png" alt="Pergunta de múltipla escolha na sessão de estudo"><br><sub>Sessão de estudo: primeiro o estudante tenta lembrar</sub></td>
    <td width="50%"><img src="docs/img/sessao-feedback.png" alt="Correção com trecho do material e nota sugerida"><br><sub>Correção imediata, trecho do material e nota 0–5 sugerida</sub></td>
  </tr>
  <tr>
    <td><img src="docs/img/material.png" alt="Página de um material com as perguntas geradas"><br><sub>Material com as perguntas geradas</sub></td>
    <td><img src="docs/img/calendario.png" alt="Calendário de revisões"><br><sub>Calendário de revisões</sub></td>
  </tr>
  <tr>
    <td><img src="docs/img/pesquisa.png" alt="Painel da pesquisa"><br><sub>Painel da pesquisa</sub></td>
    <td><img src="docs/img/avaliacao.png" alt="Avaliação das perguntas por especialistas"><br><sub>Avaliação das perguntas por especialistas</sub></td>
  </tr>
</table>

Veja também o [painel no modo noturno](docs/img/painel-noturno.png), o [painel de progresso completo](docs/img/progresso.png), a [tela de envio de material](docs/img/novo-material.png) e a [versão para celular](docs/img/celular-painel.png). As imagens foram feitas no modo de demonstração (perguntas criadas pela heurística local, sem IA).

## Do projeto à implementação

| Previsto no projeto                                                                      | Como está implementado                                                                                                                                                                                                                     |
| ---------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Back-end que recebe textos e gera perguntas via API de LLM, em vários níveis de Bloom    | Módulo de geração com _prompts_ estruturados, saída em JSON validada por esquema, divisão de textos longos em partes, distribuição por nível de Bloom e tipo, e verificação de fidelidade ao texto ([detalhes](docs/arquitetura.md#7-geração-de-perguntas)) |
| Faixa de dificuldade de Auble e Franks (1978) — “dificuldade desejável”                  | O _prompt_ exige paráfrase (não cópia literal do texto), distratores plausíveis e dificuldade de 1 a 5; o modo automático ajusta a dificuldade pelo desempenho do estudante                                                               |
| GPT-4 (OpenAI) “ou equivalente”                                                          | Camada independente de fornecedor: OpenAI, Anthropic (Claude), Google (Gemini) ou qualquer API compatível com a da OpenAI (Ollama, OpenRouter, Groq…); modo `demo` sem IA para testes                                                   |
| SM-2 com qualidade 0–5 e EF inicial 2,5                                                  | Implementação fiel a Woźniak (1990), incluindo a repetição no mesmo dia das respostas com nota < 4 ([detalhes](docs/arquitetura.md#61-sm-2))                                                                                               |
| Revisões intercaladas, nunca em blocos (Rohrer; Taylor, 2007)                            | Fila de cada sessão intercalada em dois níveis (material e tópico) por um algoritmo guloso que evita repetições adjacentes                                                                                                                  |
| React (SPA) + Node.js/Express + PostgreSQL, API REST                                     | React 19 + Vite, Express 5 + TypeScript, PostgreSQL 16 com Drizzle ORM                                                                                                                                                                     |
| Telas: cadastro/login, submissão de materiais, questionário, calendário, progresso       | Todas implementadas, com painel de progresso mostrando a retenção estimada (curva de esquecimento do FSRS)                                                                                                                                  |
| Documento de arquitetura com diagramas UML de componentes, sequência e ER                | [docs/arquitetura.md](docs/arquitetura.md)                                                                                                                                                                                                 |
| Validação: 5–10 participantes, 3 semanas, pré/pós-teste, grupo de controle, SUS e logs   | Módulo de pesquisa completo + [protocolo passo a passo](docs/validacao.md)                                                                                                                                                                 |
| Avaliação das perguntas por especialistas (relevância, fidelidade, nível cognitivo)       | Tela de avaliação para o papel “avaliador” e exportação das notas                                                                                                                                                                          |
| Análise: t pareado ou Wilcoxon; t independente ou Mann-Whitney                           | `research/analise.py` escolhe o teste pela normalidade (Shapiro-Wilk) e gera relatório com tabelas e gráficos                                                                                                                             |

## Início rápido

### Opção A — Docker (recomendado para testar ou implantar)

Requer apenas o [Docker](https://docs.docker.com/get-docker/) com o Compose.

```bash
cp .env.example .env          # no Windows (PowerShell): Copy-Item .env.example .env
# Edite o .env: defina JWT_SECRET (gere com o comando abaixo) e, se quiser, o provedor de IA
node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"
docker compose up -d --build
```

Acesse **http://localhost:3333**. As migrações do banco são aplicadas automaticamente. Para carregar os dados de demonstração (nunca no servidor do estudo: eles incluem participantes fictícios):

```bash
docker compose exec -e SEED_FORCE=true app node apps/api/dist/db/seed.js
```

Para publicar na internet — de graça, com **GitHub + Render + Neon** (o `render.yaml` já está pronto), ou em servidor próprio —, veja o [guia de implantação](docs/implantacao.md).

### Opção B — Desenvolvimento local

Requer **Node.js 22.12+** e **PostgreSQL 16** (ou o Docker, só para o banco).

```bash
npm install
cp .env.example .env
docker compose -f docker-compose.dev.yml up -d   # PostgreSQL com os bancos "engrama" e "engrama_test"
npm run db:migrate
npm run db:seed                                  # opcional: contas e dados de demonstração
npm run dev                                      # API em :3333 e front-end em http://localhost:5173
```

<details>
<summary>Sem Docker: criando os bancos num PostgreSQL instalado localmente</summary>

```bash
sudo -u postgres psql -c "CREATE ROLE engrama LOGIN PASSWORD 'engrama';"
sudo -u postgres psql -c "CREATE DATABASE engrama OWNER engrama;"
sudo -u postgres psql -c "CREATE DATABASE engrama_test OWNER engrama;"
```

</details>

### Contas de demonstração

O comando de _seed_ cria três materiais, cerca de três semanas de histórico de estudo simulado e as contas abaixo (recriadas a cada execução). Para demonstrar o módulo de pesquisa, cria também três participantes **fictícios** (`P-SIM01` no grupo experimental, `P-SIM02` e `P-SIM03` no controle) e um teste de retenção com pré e pós-teste respondidos — assim dá para ver o painel, exportar os CSVs e rodar o script de análise antes do estudo real. Esses dados são simulados e não devem ser usados como resultado.

Para demonstrar os **grupos de estudo**, o estudante demo é o responsável pelo grupo “Grupo de estudos – ADS 2026”, com cinco colegas **fictícios** (Ana Souza, Bruno Lima, Carla Dias, Diego Martins e Elisa Nunes), cada um com o próprio histórico simulado — uns cumprem a meta semanal, outros não — e dois materiais compartilhados (um do estudante demo e outro da Ana; a Carla já importou o do estudante demo). Os colegas não têm grupo na pesquisa, por isso ficam fora das análises.

| Papel        | E-mail                 | Senha          |
| ------------ | ---------------------- | -------------- |
| Estudante    | `demo@engrama.app`     | `demo1234`     |
| Pesquisador  | `pesquisa@engrama.app` | `pesquisa1234` |
| Colegas do grupo de estudo (fictícios) | `ana.souza@engrama.app`, `bruno.lima@engrama.app`, `carla.dias@engrama.app`, `diego.martins@engrama.app`, `elisa.nunes@engrama.app` | `colega1234` |

Novos cadastros recebem o papel de estudante; os e-mails listados em `RESEARCHER_EMAILS` recebem o de pesquisador, que pode promover participantes a avaliadores.

## Configurar a IA

Sem configuração, a plataforma roda no modo **`demo`**: as perguntas são criadas por uma heurística local (lacunas e verdadeiro/falso a partir de frases do texto), útil só para testes. Para usar um modelo de linguagem, defina no `.env`:

| Provedor                          | Configuração mínima                                                                           |
| --------------------------------- | --------------------------------------------------------------------------------------------- |
| OpenAI                            | `LLM_PROVIDER=openai` e `LLM_API_KEY=...`                                                     |
| Anthropic (Claude)                | `LLM_PROVIDER=anthropic` e `LLM_API_KEY=...`                                                  |
| Google (Gemini)                   | `LLM_PROVIDER=gemini` e `LLM_API_KEY=...`                                                     |
| Compatível com OpenAI (ex.: Ollama) | `LLM_PROVIDER=openai-compatible`, `LLM_BASE_URL=http://localhost:11434/v1` e `LLM_MODEL=...` |

O modelo padrão de cada provedor pode ser trocado em `LLM_MODEL`. Antes de liberar para participantes, confira a configuração e a qualidade das perguntas num texto de exemplo:

```bash
npm run llm:check -w apps/api                          # usa um texto de exemplo
npm run llm:check -w apps/api -- meu-texto.txt 8       # seu texto, 8 perguntas
docker compose exec app node apps/api/dist/scripts/llm-check.js   # no Docker
```

> **Privacidade:** o texto dos materiais (e as respostas abertas, para correção) é enviado ao provedor de IA escolhido. Informe isso aos participantes no termo de consentimento — ou use um modelo local via Ollama.

Todas as variáveis de ambiente estão documentadas em [`.env.example`](.env.example).

## Testes

```bash
npm test               # API (unitários + integração com PostgreSQL) e front-end (unitários)
npm run build && npm run e2e   # ponta a ponta no navegador (Playwright), com a API em modo produção
npm run typecheck      # verificação de tipos (TypeScript)
npm run format:check   # formatação (Prettier)
cd research && python -m unittest test_analise.py   # script de análise estatística
```

Os testes de integração e E2E usam o banco `TEST_DATABASE_URL` (padrão: `engrama_test`), cujo conteúdo é apagado pelos testes — nunca aponte essa variável para o banco do estudo. Na primeira execução do E2E, instale o navegador com `npx playwright install chromium` (dentro de `apps/web`). A integração contínua (GitHub Actions) roda tudo isso a cada _push_.

## Estrutura do projeto

```
engrama/
├── apps/
│   ├── api/                      Back-end (Node.js + Express + TypeScript)
│   │   ├── src/
│   │   │   ├── config/           Variáveis de ambiente (validadas com Zod)
│   │   │   ├── db/               Esquema do banco (Drizzle), migrações e dados de demonstração
│   │   │   ├── middleware/       Autenticação e tratamento de erros
│   │   │   ├── modules/
│   │   │   │   ├── auth/         Cadastro, login e sessão (JWT em cookie httpOnly)
│   │   │   │   ├── materials/    Materiais e extração de texto (PDF, DOCX, TXT, MD)
│   │   │   │   ├── generation/   Prompts, validação e geração de perguntas
│   │   │   │   ├── llm/          Clientes dos provedores de IA
│   │   │   │   ├── grading/      Correção de respostas abertas
│   │   │   │   ├── srs/          SM-2, intercalação, nota sugerida e retenção estimada
│   │   │   │   ├── study/        Sessões de estudo
│   │   │   │   ├── stats/        Progresso, calendário e previsões
│   │   │   │   ├── groups/       Grupos de estudo: convites, meta semanal, atividade e materiais compartilhados
│   │   │   │   ├── research/     Grupos, testes de retenção, SUS, avaliação e exportação
│   │   │   │   └── users/, cards/
│   │   │   └── scripts/          llm-check e geração do dicionário de dados
│   │   ├── drizzle/              Migrações SQL
│   │   └── tests/                Testes unitários e de integração (Vitest + Supertest)
│   └── web/                      Front-end (React + Vite + Tailwind CSS)
│       ├── src/pages/            Telas
│       ├── src/components/       Componentes de interface e gráficos
│       ├── src/lib/              Cliente da API, consultas (TanStack Query) e utilitários
│       └── e2e/                  Testes de ponta a ponta (Playwright)
├── research/                     Script de análise estatística (Python)
├── docs/                         Arquitetura, validação, implantação e dicionário de dados
├── docker/                       Backup do banco e inicialização do PostgreSQL de desenvolvimento
├── Dockerfile, docker-compose.yml       Imagem e implantação
├── docker-compose.https.yml, Caddyfile  HTTPS automático (Caddy)
├── render.yaml                          Publicação no Render (Blueprint)
└── docker-compose.dev.yml               PostgreSQL para desenvolvimento
```

## Documentação

- [Arquitetura](docs/arquitetura.md): componentes, diagramas de sequência e entidade-relacionamento, algoritmos (SM-2, intercalação, retenção estimada), geração de perguntas, segurança e usabilidade.
- [Protocolo de validação](docs/validacao.md): como conduzir o estudo com participantes usando a plataforma, do recrutamento à análise.
- [Implantação](docs/implantacao.md): publicação no GitHub, hospedagem gratuita (Render + Neon) ou em servidor próprio, backups, atualização e solução de problemas.
- [Dicionário de dados](docs/dicionario-de-dados.md): colunas de cada arquivo exportado (gerado a partir do código com `npm run docs:data-dictionary -w apps/api`).
- [Análise estatística](research/README.md): uso do script e escolha dos testes.

## Limitações e próximos passos

- **Qualidade das perguntas depende do modelo**: a verificação de fidelidade descarta perguntas sem respaldo no texto, mas não garante que todas sejam boas — por isso existem a revisão pelo estudante, a sinalização de problemas e a avaliação por especialistas.
- **Estimativa de retenção aproximada**: o SM-2 não tem modelo probabilístico; a retenção exibida usa a curva do FSRS tomando o intervalo do SM-2 como estabilidade. A calibração pode ser conferida com os dados (escore de Brier no relatório). A migração do agendador para o FSRS, prevista no projeto, pode aproveitar o histórico de revisões já registrado.
- **Tarefas de geração em memória**: a geração roda no próprio processo da API; se o servidor reiniciar durante uma geração, ela é marcada como falha e pode ser repetida. Para muitos usuários simultâneos, o próximo passo seria uma fila dedicada.
- **Texto apenas**: imagens, fórmulas e tabelas dos PDFs não são interpretadas.
- **Sem notificações**: lembretes por e-mail ou notificação do navegador ainda não existem; a aderência ao calendário depende de o participante abrir a plataforma.

## Autoria e licença

Desenvolvido por Erick Pereira Camargo como parte do Trabalho de Graduação na FATEC Itapetininga. Nenhuma licença de uso foi definida ainda (`"license": "UNLICENSED"`): antes de publicar o código, escolha uma licença (por exemplo, MIT) de acordo com as regras da instituição.
