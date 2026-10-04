# Documento de arquitetura — Engrama

Este documento corresponde à 2ª etapa da metodologia do projeto (“Projeto da Arquitetura”): descreve a arquitetura técnica, o modelo de dados e o fluxo de comunicação entre os componentes, com diagramas UML de **componentes**, **sequência** e **entidade-relacionamento**. Também registra as decisões de projeto e os algoritmos que operacionalizam a fundamentação teórica do trabalho.

Os diagramas estão em [Mermaid](https://mermaid.js.org/) e são exibidos diretamente pelo GitHub. Para usá-los no texto do TG, copie o bloco de código em [mermaid.live](https://mermaid.live) e exporte como PNG ou SVG.

## Sumário

1. [Visão geral](#1-visão-geral)
2. [Decisões de tecnologia](#2-decisões-de-tecnologia)
3. [Diagrama de componentes](#3-diagrama-de-componentes)
4. [Diagramas de sequência](#4-diagramas-de-sequência)
5. [Modelo de dados](#5-modelo-de-dados)
6. [Algoritmos de aprendizagem](#6-algoritmos-de-aprendizagem)
7. [Geração de perguntas](#7-geração-de-perguntas)
8. [Grupos de estudo](#8-grupos-de-estudo)
9. [Segurança e privacidade](#9-segurança-e-privacidade)
10. [Usabilidade](#10-usabilidade)
11. [Qualidade e testes](#11-qualidade-e-testes)
12. [Referências usadas na implementação](#12-referências-usadas-na-implementação)
12. [Apêndice: rotas da API](#apêndice-rotas-da-api)

## 1. Visão geral

A plataforma segue a arquitetura prevista na seção 6.4 do projeto: um front-end SPA em React que se comunica por HTTP/JSON com uma API REST em Node.js, que concentra as regras de negócio e persiste os dados em PostgreSQL. A API consome, por HTTPS, a API de um modelo de linguagem (LLM) para gerar e corrigir perguntas.

No back-end, cada responsabilidade é um **módulo** com rotas, serviço e testes próprios (um “monólito modular”). O SM-2 e os demais algoritmos de aprendizagem ficam no módulo `srs` como **funções puras** — sem acesso a banco ou rede —, o que os torna fáceis de testar e de substituir (por exemplo, pelo FSRS).

Em produção, um único processo Node.js serve a API e os arquivos compilados do front-end. Estar na mesma origem simplifica a autenticação por cookie, dispensa CORS e permite uma política de segurança de conteúdo (CSP) restritiva.

## 2. Decisões de tecnologia

| Aspecto            | Escolha                                                             | Justificativa                                                                                                                                                                                                                  |
| ------------------ | ------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Linguagem          | TypeScript no front-end e no back-end                               | Uma só linguagem em toda a pilha; tipagem estática reduz erros na integração entre as camadas.                                                                                                                                  |
| Back-end           | Node.js 22 + Express 5                                              | Opção prevista no projeto (a alternativa era Python/FastAPI). O Express é maduro e simples; o Node lida bem com muitas chamadas de rede simultâneas, como as feitas à API do LLM.                                              |
| Banco de dados     | PostgreSQL 16                                                       | Previsto no projeto. Consultas por datas e fusos horários (calendário, “dia de estudo”), agregações para as estatísticas e colunas `jsonb` para alternativas e parâmetros.                                                   |
| Acesso a dados     | Drizzle ORM + migrações SQL versionadas                             | Consultas tipadas próximas do SQL (importante para as estatísticas), sem mecanismo binário separado; as migrações ficam em `apps/api/drizzle` e são aplicadas na inicialização.                                                  |
| Validação          | Zod                                                                 | Valida toda entrada da API, as variáveis de ambiente e as respostas do LLM.                                                                                                                                                   |
| LLM                | Camada própria com adaptadores (OpenAI, Anthropic, Gemini, compatível com OpenAI) | O projeto prevê “GPT-4 ou equivalente”: a troca de provedor é feita por configuração, sem alterar código. Cada adaptador usa o recurso de saída estruturada do fornecedor.                                                  |
| Front-end          | React 19, Vite, React Router, TanStack Query, Tailwind CSS, Recharts | SPA prevista no projeto. O TanStack Query cuida de cache, recarga e acompanhamento das gerações em andamento; o Tailwind mantém a consistência visual e o tema escuro.                                                          |
| Autenticação       | JWT em cookie `httpOnly` + senhas com bcrypt                        | O cookie `httpOnly` não é acessível por JavaScript, o que reduz o risco de roubo de sessão por XSS.                                                                                                                             |
| Testes             | Vitest, Supertest, Testing Library e Playwright                     | Unitários (algoritmos), de integração (API + banco), de componentes e de ponta a ponta no navegador.                                                                                                                             |
| Análise dos dados  | Python (pandas, SciPy, Matplotlib)                                  | Ferramentas padrão para os testes estatísticos previstos na seção 6.3.                                                                                                                                                         |
| Implantação        | Docker (imagem única) + Docker Compose; Blueprint do Render         | Sobe a plataforma e o banco com um comando em qualquer servidor, ou direto do GitHub no Render (com o banco no Neon).                                                                                                           |

## 3. Diagrama de componentes

```mermaid
flowchart TB
  SPA["SPA React · navegador<br/>telas, TanStack Query, gráficos"]

  subgraph API["Servidor Node.js · Express"]
    MW["Middleware: CSP, limites de tentativas, autenticação JWT"]
    AUTH["auth · users<br/>cadastro, sessão, LGPD"]
    MAT["materials<br/>materiais e extração"]
    GEN["generation<br/>prompts, validação, tarefas"]
    STU["study<br/>sessões e revisões"]
    STA["stats<br/>progresso e calendário"]
    RES["research<br/>grupos, testes, SUS, avaliação"]
    GRP["groups<br/>grupos de estudo"]
    LLM["llm<br/>adaptadores dos provedores"]
    GRD["grading<br/>correção de respostas abertas"]
    SRS["srs<br/>SM-2, intercalação, retenção"]
    ORM["Drizzle ORM · acesso a dados"]
  end

  DB[("PostgreSQL")]
  IA["Provedor de IA<br/>OpenAI · Anthropic · Gemini · Ollama"]
  PY["research/analise.py"]

  SPA -->|"REST · JSON"| MW
  MW --> AUTH & MAT & GEN & STU & STA & RES & GRP
  GRP --> STA
  RES --> GEN
  GEN --> LLM
  RES --> GRD
  STU --> GRD
  GRD --> LLM
  STU --> SRS
  STA --> SRS
  AUTH & MAT & GEN & STU & STA & RES & GRP --> ORM
  ORM --> DB
  LLM -->|"HTTPS"| IA
  RES -.->|"exportação CSV"| PY
```

Em produção, o mesmo servidor também entrega os arquivos compilados da SPA. A exportação CSV é baixada pelo pesquisador e processada fora da plataforma pelo script de análise.

| Módulo (`apps/api/src/modules`) | Responsabilidade                                                                                                               |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| `auth`, `users`                 | Cadastro com consentimento, login, sessão, preferências, exportação dos dados pessoais e exclusão da conta.                     |
| `materials`                     | CRUD de materiais e extração de texto de arquivos (PDF, DOCX, TXT, MD), com limpeza e sugestão de título e de nº de perguntas.   |
| `generation`                    | Engenharia de prompt, divisão de textos longos, distribuição por Bloom e tipo, validação e fidelidade, tarefas de geração.       |
| `llm`                           | Interface única `completeJson` para os provedores, com repetição automática em falhas temporárias e registro de tokens.         |
| `grading`                       | Correção de respostas abertas pelo LLM (com rubrica de pontos-chave) ou, na falta dele, por cobertura de palavras-chave.       |
| `srs`                           | SM-2, intercalação, nota sugerida e retenção estimada — funções puras, sem banco.                                               |
| `study`                         | Montagem da fila da sessão, correção das respostas, aplicação do SM-2 e resumo da sessão.                                        |
| `cards`                         | Edição, suspensão, sinalização, criação manual e reinício de perguntas.                                                          |
| `stats`                         | Visão geral, histórico, previsão de revisões, calendário, detalhamento por Bloom/dificuldade/tipo, intervalos e calibração.       |
| `research`                      | Participantes e grupos, testes de retenção, SUS, avaliação por especialistas e exportação pseudonimizada. Também bloqueia sessões de estudo e geração para o grupo de controle durante a pesquisa. |
| `groups`                        | Grupos de estudo: convite por código, meta semanal, resumo de atividade dos membros, compartilhamento e importação de materiais ([seção 8](#8-grupos-de-estudo)). |

## 4. Diagramas de sequência

### 4.1 Envio de material e geração de perguntas

A geração é **assíncrona**: a API registra uma tarefa, responde imediatamente (`202 Accepted`) e processa o texto em segundo plano, enquanto a tela do material acompanha o progresso.

```mermaid
sequenceDiagram
  autonumber
  actor E as Estudante
  participant W as SPA
  participant A as API
  participant G as Módulo generation
  participant L as Provedor de IA
  participant D as PostgreSQL

  E->>W: cola o texto ou escolhe um arquivo
  opt Arquivo PDF, DOCX ou TXT
    W->>A: POST /api/materials/extract
    A-->>W: texto extraído, título e nº de perguntas sugeridos
  end
  E->>W: revisa o texto e as opções de geração
  W->>A: POST /api/materials
  A->>D: INSERT materials
  A-->>W: 201 material
  W->>A: POST /api/materials/:id/generate
  A->>D: INSERT generation_jobs (status queued)
  A-->>W: 202 tarefa
  par Processamento em segundo plano
    A->>G: executar tarefa
    G->>G: dividir o texto e distribuir níveis de Bloom e tipos
    loop cada parte do texto
      G->>L: prompt + esquema JSON
      L-->>G: perguntas em JSON
      G->>G: normalizar, verificar fidelidade e duplicatas, embaralhar alternativas
      G->>D: INSERT cards e UPDATE progresso da tarefa
    end
    G->>D: UPDATE tarefa (concluída, tokens, latência, descartes)
  and Acompanhamento pela tela
    loop a cada 1,5 s enquanto a tarefa está ativa
      W->>A: GET /api/materials/:id
      A-->>W: progresso
    end
  end
  W-->>E: perguntas criadas
```

### 4.2 Sessão de estudo: responder e avaliar

```mermaid
sequenceDiagram
  autonumber
  actor E as Estudante
  participant W as SPA
  participant A as API
  participant C as Módulo grading
  participant S as Módulo srs
  participant D as PostgreSQL

  E->>W: Começar
  W->>A: POST /api/study/sessions
  A->>D: busca cartões vencidos e novos (limites diários)
  A->>S: ordenar por menor retenção e intercalar material/tópico
  A->>D: INSERT study_sessions (fila)
  A-->>W: sessão
  W->>A: GET /api/study/sessions/:id/queue
  A-->>W: perguntas (sem as respostas)
  loop cada pergunta
    W-->>E: exibe só o enunciado
    E->>W: responde ou clica em Não sei
    W->>A: POST /api/study/sessions/:id/answers
    alt múltipla escolha ou verdadeiro/falso
      A->>A: correção exata
    else resposta curta
      A->>C: corrigir com gabarito e pontos-chave
      C-->>A: veredito, nota parcial e comentário
    end
    A->>S: sugerir nota (acerto e tempo de resposta)
    A->>D: INSERT reviews (resposta, tempo, retenção prevista)
    A-->>W: correção, explicação, trecho do material, nota sugerida
    E->>W: confirma ou ajusta a nota de 0 a 5
    W->>A: POST /api/study/reviews/:id/rate
    alt primeira revisão do cartão no dia
      A->>S: sm2(estado, nota)
      S-->>A: repetições, EF e intervalo
      A->>D: UPDATE cards (próxima revisão) e UPDATE reviews
    else repetição no mesmo dia ou prática livre
      A->>D: UPDATE reviews (agendamento inalterado)
    end
    A-->>W: próxima revisão e se precisa repetir
    opt nota menor que 4
      W->>W: reinsere a pergunta 3 ou mais posições adiante
    end
  end
  W->>A: POST /api/study/sessions/:id/finish
  A-->>W: resumo da sessão
```

### 4.3 Teste de retenção (validação)

```mermaid
sequenceDiagram
  autonumber
  actor P as Pesquisador
  actor U as Participante
  participant A as API
  participant L as Provedor de IA

  P->>A: cria o teste a partir do material do participante
  A->>L: gera itens de avaliação, diferentes das perguntas de estudo
  L-->>A: itens
  P->>A: revisa e edita os itens, atribui aos participantes
  P->>A: abre a fase pré-teste
  U->>A: responde o pré-teste (sem ver o gabarito)
  Note over U,A: 3 semanas: grupo experimental usa a plataforma, controle estuda do modo habitual
  P->>A: abre a fase pós-teste (1 semana após o fim do uso)
  U->>A: responde o pós-teste
  P->>A: confere a correção das respostas abertas e exporta testes.csv
```

Enquanto o participante está no grupo de controle, a API recusa sessões de estudo e geração de perguntas (`403 control_group`) e a interface mostra apenas os materiais e os testes — sem as dicas sobre técnicas de estudo, que seriam uma intervenção. Ao retirar o participante do grupo, o uso completo é liberado.

## 5. Modelo de dados

### 5.1 Diagrama entidade-relacionamento

Os atributos abaixo são os principais; a definição completa está em [`apps/api/src/db/schema.ts`](../apps/api/src/db/schema.ts) e a migração em [`apps/api/drizzle`](../apps/api/drizzle).

```mermaid
erDiagram
  USERS ||--o{ MATERIALS : envia
  USERS ||--o{ CARDS : possui
  MATERIALS ||--o{ CARDS : origina
  MATERIALS ||--o{ GENERATION_JOBS : "é processado em"
  GENERATION_JOBS |o--o{ CARDS : cria
  USERS ||--o{ STUDY_SESSIONS : realiza
  STUDY_SESSIONS |o--o{ REVIEWS : registra
  CARDS ||--o{ REVIEWS : "é revisado em"
  USERS ||--o{ SUS_RESPONSES : preenche
  CARDS ||--o{ QUESTION_EVALUATIONS : recebe
  USERS ||--o{ QUESTION_EVALUATIONS : avalia
  RETENTION_TESTS ||--o{ RETENTION_TEST_ITEMS : contém
  RETENTION_TESTS ||--o{ RETENTION_TEST_ASSIGNMENTS : "é atribuído em"
  USERS ||--o{ RETENTION_TEST_ASSIGNMENTS : recebe
  RETENTION_TEST_ASSIGNMENTS ||--o{ RETENTION_TEST_ATTEMPTS : "pré e pós"
  RETENTION_TEST_ATTEMPTS ||--o{ RETENTION_TEST_ANSWERS : contém
  RETENTION_TEST_ITEMS ||--o{ RETENTION_TEST_ANSWERS : responde
  USERS ||--o{ STUDY_GROUPS : "é responsável por"
  STUDY_GROUPS ||--o{ STUDY_GROUP_MEMBERS : reúne
  USERS ||--o{ STUDY_GROUP_MEMBERS : participa
  STUDY_GROUPS ||--o{ STUDY_GROUP_MATERIALS : recebe
  MATERIALS ||--o{ STUDY_GROUP_MATERIALS : "é compartilhado em"
  USERS ||--o{ STUDY_GROUP_MATERIALS : compartilha
  MATERIALS |o--o{ MATERIALS : "é copiado em"

  USERS {
    uuid id PK
    varchar email UK
    text password_hash
    enum role "student, evaluator, researcher"
    varchar participant_code UK "código pseudonimizado"
    enum study_group "experimental, control"
    enum course_modality "presencial, ead (opcional)"
    varchar timezone
    smallint day_start_hour
    smallint new_cards_per_day
    timestamptz consent_at
  }
  MATERIALS {
    uuid id PK
    uuid user_id FK
    varchar title
    text content
    enum source_type "text, pdf, docx, txt"
    int word_count
    bool evaluation_pool
    uuid copied_from_id FK "cópia importada de um grupo"
  }
  GENERATION_JOBS {
    uuid id PK
    uuid material_id FK
    enum status "queued, running, succeeded, failed"
    varchar provider
    varchar model
    varchar prompt_version
    jsonb params
    int questions_created
    jsonb rejection_reasons
    int input_tokens
    int output_tokens
    int latency_ms
  }
  CARDS {
    uuid id PK
    uuid material_id FK
    enum type "multiple_choice, true_false, short_answer"
    enum bloom_level
    smallint difficulty "1 a 5"
    varchar topic
    text question
    jsonb options
    text answer
    text source_excerpt
    float fidelity_score
    int repetitions "SM-2 n"
    float ease_factor "SM-2 EF"
    int interval_days "SM-2 I"
    timestamptz due_at "nulo = novo"
  }
  STUDY_SESSIONS {
    uuid id PK
    uuid user_id FK
    enum mode "scheduled, practice"
    jsonb card_ids "fila intercalada"
    timestamptz started_at
    timestamptz ended_at
  }
  REVIEWS {
    uuid id PK
    uuid card_id FK
    uuid session_id FK
    bool is_correct
    int response_time_ms
    smallint suggested_quality
    smallint quality "0 a 5"
    bool is_redrill
    float prev_ease_factor
    int new_interval_days
    int days_late
    float predicted_recall
  }
  SUS_RESPONSES {
    uuid id PK
    uuid user_id FK
    jsonb answers "10 itens"
    float score "0 a 100"
  }
  QUESTION_EVALUATIONS {
    uuid id PK
    uuid card_id FK
    uuid evaluator_id FK
    smallint relevance
    smallint fidelity
    smallint clarity
    smallint difficulty_adequacy
    bool bloom_agrees
  }
  RETENTION_TESTS {
    uuid id PK
    varchar title
    text source_text
    enum generation_status
  }
  RETENTION_TEST_ITEMS {
    uuid id PK
    uuid test_id FK
    enum type
    enum bloom_level
    text question
    text answer
  }
  RETENTION_TEST_ASSIGNMENTS {
    uuid id PK
    uuid test_id FK
    uuid user_id FK
    enum open_phase "closed, pre, post"
  }
  RETENTION_TEST_ATTEMPTS {
    uuid id PK
    uuid assignment_id FK
    enum phase "pre, post"
    float score
    int total
  }
  RETENTION_TEST_ANSWERS {
    uuid id PK
    uuid attempt_id FK
    uuid item_id FK
    bool is_correct
    float score
    uuid overridden_by_id FK
  }
  STUDY_GROUPS {
    uuid id PK
    varchar name
    text description
    varchar invite_code UK "8 caracteres"
    uuid owner_id FK "responsável"
    smallint weekly_goal_days "1 a 7"
  }
  STUDY_GROUP_MEMBERS {
    uuid group_id FK
    uuid user_id FK
    timestamptz joined_at
  }
  STUDY_GROUP_MATERIALS {
    uuid id PK
    uuid group_id FK
    uuid material_id FK
    uuid shared_by_id FK
    timestamptz shared_at
  }
```

Decisões do modelo:

- **Estado do SM-2 no cartão** (`repetitions`, `ease_factor`, `interval_days`, `due_at`) e **histórico completo em `reviews`**, com o estado antes e depois de cada revisão. Assim o agendamento é rápido de consultar e o histórico permite reconstruir, auditar ou reprocessar o agendamento com outro algoritmo.
- **Cópia das características da pergunta na revisão** (`question_type`, `bloom_level`, `difficulty`, `material_id`): os logs continuam corretos mesmo que a pergunta seja editada ou excluída depois.
- **`predicted_recall`**: a retenção estimada no momento da resposta, comparável com o acerto observado (calibração).
- **Exclusão em cascata**: excluir a conta apaga todos os dados do participante (LGPD); referências de auditoria usam `SET NULL`.
- **Código do participante** (`participant_code`) separado do e-mail: as exportações usam apenas esse código.
- **Cópias independentes nos grupos de estudo**: importar um material compartilhado cria um material e cartões novos na conta de quem importa, com `copied_from_id` apontando para o original (`SET NULL` se o original for excluído). Assim cada estudante tem o próprio agendamento, e nenhum histórico de revisões atravessa contas.

### 5.2 Ciclo de vida de um cartão

```mermaid
stateDiagram-v2
  [*] --> Novo: gerado pela IA ou criado pelo estudante
  Novo --> Aprendendo: primeira revisão
  Aprendendo --> Jovem: intervalo de 6 dias ou mais
  Jovem --> Maduro: intervalo de 21 dias ou mais
  Jovem --> Aprendendo: nota menor que 3 (lapso)
  Maduro --> Aprendendo: nota menor que 3 (lapso)
  Novo --> Suspenso: suspensa pelo estudante
  Aprendendo --> Suspenso
  Jovem --> Suspenso
  Maduro --> Suspenso
  Suspenso --> Aprendendo: reativada
```

As faixas (aprendendo: intervalo &lt; 6 dias; jovem: &lt; 21 dias; maduro: ≥ 21 dias) servem apenas para os gráficos de progresso; o limite de 21 dias para “maduro” é o mesmo usado pelo Anki.

## 6. Algoritmos de aprendizagem

### 6.1 SM-2

Implementado em [`srs/sm2.ts`](../apps/api/src/modules/srs/sm2.ts) conforme a descrição original do SuperMemo 2 (WOŹNIAK, 1990):

- Todo cartão começa com fator de facilidade **EF = 2,5**.
- Após cada revisão, o estudante recebe uma nota **q de 0 a 5**. Com **q ≥ 3** (lembrou), o intervalo avança: **I(1) = 1 dia**, **I(2) = 6 dias** e **I(n) = I(n−1) × EF** para n > 2, com arredondamento para cima.
- Com **q < 3** (esqueceu), as repetições recomeçam do início (I(1), I(2)…) e o lapso é contabilizado.
- Em toda revisão o EF é ajustado: **EF′ = EF + (0,1 − (5 − q) × (0,08 + (5 − q) × 0,02))**, com mínimo de 1,3.
- **Passo 7 do SM-2**: no mesmo dia, as perguntas com q < 4 são repetidas até alcançar q ≥ 4 (no máximo 3 repetições por pergunta na sessão). Essas repetições **não alteram o agendamento**.

| Nota q | Significado                                  | Variação do EF |
| :----: | -------------------------------------------- | :------------: |
|   5    | Lembrou com facilidade                       |     +0,10      |
|   4    | Lembrou após alguma hesitação                |      0,00      |
|   3    | Lembrou com muita dificuldade                |     −0,14      |
|   2    | Errou, mas a resposta pareceu fácil ao ver   |     −0,32      |
|   1    | Errou, mas reconheceu a resposta ao vê-la    |     −0,54      |
|   0    | Não lembrou nada                             |     −0,80      |

Exemplos calculados pela própria implementação (intervalos sucessivos, em dias):

| Sequência de notas      | Intervalos                 | EF final |
| ----------------------- | -------------------------- | :------: |
| 5, 5, 5, 5, 5           | 1 → 6 → 17 → 48 → 140      |   3,00   |
| 4, 4, 4, 4, 4           | 1 → 6 → 15 → 38 → 95       |   2,50   |
| 3, 3, 3, 3, 3           | 1 → 6 → 14 → 30 → 59       |   1,80   |
| 4, 4, 4, **1**, 4, 4, 4 | 1 → 6 → 15 → **1** → 1 → 6 → 12 |   1,96   |

Decisões de interpretação (registradas porque a descrição original deixa margem):

1. **EF atualizado em toda revisão**, inclusive quando q < 3. A frase original “recomeçar as repetições sem alterar o EF” foi lida como “sem reiniciar o EF para 2,5”, como na maioria das implementações conhecidas. Para a outra leitura, basta não aplicar a variação quando q < 3 em `sm2()`.
2. **O intervalo usa o EF anterior à revisão** e só depois o EF é atualizado.
3. **“Dia de estudo”**: as datas de revisão são calculadas no fuso horário do estudante, e o dia começa às 4h (configurável). Quem estuda à 1h da madrugada ainda está no “dia anterior”, e uma revisão agendada para “amanhã” fica disponível a partir das 4h do dia seguinte.
4. **Revisões atrasadas** usam o intervalo agendado (como no SM-2 original); o atraso fica registrado em `reviews.days_late` para a análise de aderência ao calendário.
5. **Prática livre** (fora do agendamento) é registrada com `is_practice = true` e não altera o agendamento.

### 6.2 Nota sugerida

O estudante sempre confirma a nota — a autoavaliação exercita a metacognição —, mas a plataforma sugere uma ([`srs/quality.ts`](../apps/api/src/modules/srs/quality.ts)), o que reduz o esforço e a variação entre participantes:

- “Não sei” → **0**; resposta errada → **1**.
- Resposta curta com crédito parcial (nota da correção s de 0 a 1): s < 0,2 → **1**; s < 0,5 → **2**; s < 0,8 → **3**.
- Resposta correta: a nota depende da fluência. O tempo esperado é o tempo de leitura do enunciado (≈ 200 palavras/min) mais uma folga (6 s no verdadeiro/falso, 10 s na múltipla escolha, 25 s na resposta curta). Até esse tempo → **5**; até 2,5 vezes → **4**; acima → **3**.

### 6.3 Intercalação

Implementada em [`srs/interleave.ts`](../apps/api/src/modules/srs/interleave.ts), operacionaliza Rohrer e Taylor (2007): em cada sessão, perguntas de conteúdos diferentes são apresentadas de forma intercalada, nunca em blocos.

- **Algoritmo guloso “mais restante primeiro, nunca igual ao anterior”**: a cada posição, escolhe-se, entre os grupos diferentes do último usado, o que tem mais itens restantes (empates por sorteio). Essa estratégia só coloca dois itens do mesmo grupo lado a lado quando é inevitável (quando um grupo tem mais da metade dos itens).
- **Dois níveis**: primeiro os tópicos são intercalados dentro de cada material; depois, os materiais entre si. Com um único material, a fila alterna os tópicos (o LLM rotula cada pergunta com um tópico).
- **Repetição no mesmo dia**: a pergunta volta pelo menos 3 posições adiante, em um ponto cujos vizinhos sejam de outro material ou tópico.
- A sessão agendada prioriza as revisões vencidas com **menor retenção estimada** e completa com perguntas novas até o limite diário.

### 6.4 Retenção estimada

O SM-2 não tem um modelo probabilístico de memória. Para o painel de progresso (“retenção estimada”, prevista na 5ª etapa), adota-se a curva de esquecimento do FSRS (OPEN SPACED REPETITION, 2023), em [`srs/retention.ts`](../apps/api/src/modules/srs/retention.ts):

**R(t, S) = (1 + (19/81) · t / S)^(−0,5)**

em que _t_ é o tempo desde a última revisão (dias) e _S_ é a estabilidade, o intervalo para o qual R = 90%. Como aproximação, _S_ é o intervalo atual do SM-2 — a hipótese é de que o SM-2 agenda a revisão perto do ponto em que a retenção cai para cerca de 90%.

Como essa hipótese pode não se confirmar, cada revisão registra a retenção prevista (`predicted_recall`), e o painel de progresso e o relatório de análise comparam previsão e acerto observado (**calibração**, com escore de Brier). É uma forma de avaliar a estimativa com os próprios dados do estudo — e um ponto de partida para a migração ao FSRS prevista no projeto.

### 6.5 Dificuldade adaptativa

No modo de dificuldade “automático”, cada nova geração para um material considera o desempenho do estudante nele (revisões avaliadas, sem repetições do mesmo dia): com pelo menos 10 revisões, taxa de acerto ≥ 85% pede perguntas mais difíceis, ≤ 60% pede perguntas mais acessíveis; caso contrário, mantém a faixa de dificuldade desejável. A instrução correspondente é incluída no prompt.

## 7. Geração de perguntas

### 7.1 Fluxo

1. **Divisão do texto** ([`chunking.ts`](../apps/api/src/modules/generation/chunking.ts)): textos longos são divididos em partes de cerca de 1.800 palavras, respeitando parágrafos; as perguntas são distribuídas entre as partes proporcionalmente ao tamanho, com no máximo 12 por chamada.
2. **Distribuição** ([`bloom.ts`](../apps/api/src/modules/generation/bloom.ts)): o total é repartido entre os níveis de Bloom e os tipos escolhidos (método dos maiores restos; por padrão, 50% múltipla escolha, 35% resposta curta e 15% verdadeiro/falso).
3. **Prompt** ([`prompts.ts`](../apps/api/src/modules/generation/prompts.ts)): instruções de sistema fixas + pedido com as quantidades, a dificuldade, o foco opcional do estudante, a lista de perguntas já existentes (para não repetir) e o texto delimitado por `<texto>`.
4. **Saída estruturada**: o LLM responde num esquema JSON fixo (Structured Outputs na OpenAI, _tool use_ na Anthropic, modo JSON no Gemini e nos compatíveis). Uma resposta fora do formato é pedida de novo uma vez.
5. **Validação** ([`validate.ts`](../apps/api/src/modules/generation/validate.ts)): normalização dos campos; checagem das alternativas e da resposta; **verificação de fidelidade** (o trecho citado precisa ser encontrado no texto: similaridade mínima de 0,35 entre os radicais das palavras de conteúdo do trecho e a melhor janela do material); **descarte de duplicatas** (similaridade ≥ 0,8 com outra pergunta); **embaralhamento das alternativas** no servidor, para que a posição da correta não siga padrões do modelo.
6. **Registro**: as perguntas aceitas viram cartões; a tarefa guarda modelo, versão do prompt, tokens, latência, perguntas descartadas e os motivos — dados usados na seção 5 do relatório de análise.

### 7.2 Como o prompt operacionaliza a fundamentação

| Fundamentação                                                     | Instrução no prompt                                                                                                                              |
| ----------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| Prática de recuperação (ROEDIGER; KARPICKE, 2006)                 | Perguntas que obrigam a **evocar** a informação, não só reconhecê-la; resposta curta com resposta-modelo e pontos-chave.                         |
| Esforço em direção à compreensão (AUBLE; FRANKS, 1978)            | **Dificuldade desejável**: parafrasear em vez de copiar, sem pistas que entreguem a resposta; distratores plausíveis; dificuldade estimada de 1 a 5. |
| Taxonomia de Bloom revisada (ANDERSON; KRATHWOHL, 2001)           | Quantidade exata por nível; perguntas de “aplicar” trazem uma situação nova; “criar” sempre como resposta curta.                                   |
| Feedback como amplificador do efeito de teste                     | Explicação de 1 a 3 frases, incluindo por que os distratores estão errados.                                                                       |
| Fidelidade ao texto                                               | Toda pergunta respondível só com o texto e com o trecho literal que a sustenta (verificado depois).                                              |
| Intercalação (ROHRER; TAYLOR, 2007)                               | Rótulo de tópico curto e consistente em cada pergunta.                                                                                            |
| Raciocínio passo a passo (WEI et al., 2022)                       | Planejamento explícito: o modelo lista os conceitos-centrais (`key_concepts`) antes de escrever as perguntas.                                     |

A versão do prompt (`PROMPT_VERSION`) é gravada em cada geração. Ao ajustar o prompt, incremente a versão para poder comparar as gerações no relatório.

### 7.3 Testes de retenção

Os itens dos testes de retenção usam o mesmo gerador com a finalidade “avaliação”: itens independentes, que cobrem as ideias centrais e são **diferentes das perguntas de estudo** do participante (que são enviadas como lista a evitar). Isso evita que o pós-teste favoreça artificialmente o grupo experimental por repetir perguntas já praticadas. O pesquisador revisa e edita os itens antes de liberar o teste.

### 7.4 Correção de respostas abertas

Com um LLM configurado, a resposta do estudante é comparada à resposta-modelo e aos pontos-chave, e o modelo devolve um veredito (correta, parcial, incorreta), uma nota de 0 a 1 e um comentário. Sem LLM (ou em caso de falha), usa-se a cobertura das palavras-chave. Nos testes de retenção, o pesquisador pode corrigir manualmente qualquer resposta, e a alteração fica registrada.

## 8. Grupos de estudo

A constância é um dos maiores desafios de quem estuda sozinho — sobretudo na educação a distância —, e o efeito de espaçamento só aparece para quem volta ao conteúdo ao longo das semanas. Os grupos de estudo (módulo `groups`) acrescentam um apoio social a esse hábito: colegas combinam uma **meta de dias de estudo por semana**, acompanham o progresso uns dos outros e compartilham materiais. A proposta é **cooperativa**: não há ranking nem pontuação comparativa, e sim o progresso coletivo rumo a uma meta comum.

### 8.1 Regras

- **Entrada por convite**: cada grupo tem um código de 8 caracteres sem símbolos ambíguos (sem 0/O e 1/I), sorteado com aleatoriedade criptográfica. A entrada aceita o código em qualquer caixa, com espaços ou hífen; o responsável pode gerar outro código, e o anterior deixa de funcionar. Tentativas com códigos errados têm limite por usuário.
- **Papéis**: quem cria o grupo é o **responsável** (edita, troca o código, remove membros e exclui o grupo). Se o responsável sai — ou exclui a conta —, a responsabilidade passa ao membro que entrou há mais tempo; quando o último membro sai, o grupo é excluído.
- **Limites**: até 50 membros por grupo e até 20 grupos por pessoa; meta de 1 a 7 dias por semana. As operações que dependem desses limites rodam em transação, com bloqueio da linha do grupo e do usuário.
- **Acesso**: quem não é membro recebe `404` em qualquer rota do grupo (a existência dele não é revelada); ações do responsável dão `403` aos demais membros.
- **Materiais**: cada membro compartilha apenas materiais próprios; o material sai do grupo quando quem o compartilhou (ou o responsável) o remove, ou quando essa pessoa deixa o grupo. **Importar** cria, na conta de quem importa, uma cópia do material e das perguntas **ativas** — só o conteúdo, com o SM-2 zerado (perguntas novas) e sem sinalizações. O histórico de revisões de quem compartilhou nunca é copiado. Importar de novo devolve a cópia existente.

### 8.2 Privacidade

Os membros veem, uns dos outros, **apenas o nome e o resumo de atividade** descrito abaixo — nunca e-mail, código de participante, respostas, perguntas ou materiais não compartilhados. Esse aviso aparece antes de criar um grupo ou de entrar em um. A exportação de dados pessoais (LGPD) inclui as participações, os grupos de que a pessoa é responsável e os materiais que ela compartilhou.

### 8.3 Resumo de atividade

Calculado na leitura (os grupos são pequenos), em duas consultas agregadas, com o **fuso horário e o início do dia de estudo de cada membro** — as mesmas regras do painel de progresso:

| Indicador | Definição |
| --- | --- |
| Dias na semana | Dias de estudo distintos com pelo menos uma revisão avaliada, entre os últimos 7 (incluindo hoje) |
| Revisões (7 dias) | Respostas avaliadas na primeira tentativa nos últimos 7 dias (sem repetições do mesmo dia nem prática livre) |
| Acertos (7 dias) | Proporção dessas respostas com nota ≥ 3 |
| Sequência | Dias seguidos com estudo até hoje (ou até ontem, se ainda não estudou hoje), numa janela de 60 dias |
| Meta cumprida | Dias na semana ≥ meta do grupo |

No grupo, o **progresso coletivo** soma os dias de cada membro limitados à meta e divide por membros × meta: quem passa da meta não compensa quem ficou para trás, e o grupo chega a 100% quando todos a cumprem. O resumo mostra também quantos membros atingiram a meta, as revisões de todos nos últimos 7 dias e em quantos desses dias alguém estudou.

```mermaid
sequenceDiagram
  autonumber
  actor A as Ana (responsável)
  actor B as Bruno
  participant W as SPA
  participant G as API · módulo groups
  participant D as PostgreSQL

  A->>W: Criar grupo (nome, meta semanal)
  W->>G: POST /api/groups
  G->>D: INSERT study_groups (código sorteado) e study_group_members
  G-->>W: 201 grupo com o código de convite
  A-->>B: envia o código (fora da plataforma)
  B->>W: Entrar com código
  W->>G: POST /api/groups/join
  G->>D: bloqueia o grupo, confere limites, INSERT study_group_members
  A->>W: Compartilhar um material
  W->>G: POST /api/groups/:id/materials
  B->>W: Importar para meus materiais
  W->>G: POST /api/groups/:id/materials/:shareId/import
  G->>D: transação: INSERT materials (copied_from_id) e cartões ativos com SM-2 zerado
  G-->>W: 201 materialId e perguntas importadas
```

### 8.4 Grupos de estudo e a pesquisa

Os grupos são uma intervenção a mais (apoio social à constância). Por isso, enquanto o participante está no **grupo de controle**, a API recusa todas as rotas de grupos (`403 control_group`) e o menu não mostra o item “Grupos”. No grupo experimental, o uso é opcional: a exportação `participantes.csv` traz a coluna `grupos_estudo` (quantos grupos de estudo a pessoa integra no momento da exportação), para que a análise possa considerar essa variável — por exemplo, como covariável do engajamento.

A **modalidade do curso** (`course_modality`: presencial ou EAD) é informada, opcionalmente, pelo próprio estudante no cadastro ou nas configurações e sai na coluna `modalidade` de `participantes.csv`. Ela permite estratificar o sorteio dos grupos e testar se o efeito da plataforma difere entre estudantes presenciais e a distância (moderação).

## 9. Segurança e privacidade

- **Senhas** com bcrypt; **sessão** por JWT (14 dias) em cookie `httpOnly`, `SameSite=Lax` e `Secure` quando há HTTPS.
- **Limites de tentativas**: login e cadastro (30 tentativas malsucedidas a cada 15 minutos por IP) gerações por IA (30 por hora por usuário) e códigos de convite de grupos de estudo inválidos (20 a cada 15 minutos por usuário).
- **Cabeçalhos de segurança** (Helmet) e **CSP** restritiva em produção: scripts, estilos e conexões só da própria origem.
- **Validação de toda entrada** com Zod e **controle de acesso por papel** (estudante, avaliador, pesquisador) em cada rota; cada consulta filtra pelo usuário autenticado.
- **Envio de arquivos** limitado a 10 MB e aos tipos PDF, DOCX, TXT e MD; o arquivo é processado em memória e não é armazenado — só o texto extraído.
- **LGPD**: aceite do termo registrado com data e hora; o participante pode baixar seus dados (JSON) e excluir a conta, o que apaga seus dados em cascata; as exportações da pesquisa usam somente o código do participante, sem nome ou e-mail.
- **Dados enviados à IA**: o texto dos materiais e as respostas abertas são enviados ao provedor configurado. O termo de consentimento deve informar isso; para evitar o envio a terceiros, use um modelo local (Ollama).

## 10. Usabilidade

A 5ª etapa prevê seguir os princípios de usabilidade de Nielsen (1994). A tabela resume como cada heurística aparece na interface e pode servir de roteiro para uma avaliação heurística.

| Heurística                                        | Na interface                                                                                                                                           |
| ------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Visibilidade do estado do sistema                 | Progresso da geração em tempo real; barra de progresso e contagem na sessão; “próxima revisão em N dias” após cada nota.                                |
| Correspondência com o mundo real                  | Linguagem do estudante (“Como foi lembrar?”, “Não sei”), descrição de cada nota 0–5 e datas relativas (“amanhã”, “em 6 dias”).                          |
| Controle e liberdade do usuário                   | Sair da sessão a qualquer momento (o progresso fica salvo), prática livre sem afetar o agendamento, editar, suspender ou reiniciar perguntas.           |
| Consistência e padrões                            | Mesmos componentes, cores e termos em todas as telas; modo claro e noturno (botão da lua no topo das telas).                                          |
| Prevenção de erros                                | Contagem de palavras e limites no envio do material; revisão do texto extraído antes de salvar; confirmação antes de ações destrutivas.                |
| Reconhecer em vez de lembrar                      | Trecho do material e explicação exibidos junto da correção; nota sugerida já destacada.                                                               |
| Flexibilidade e eficiência                        | Atalhos de teclado na sessão; Enter aceita a nota sugerida; estudo por material ou geral.                                                             |
| Estética e design minimalista                     | Sessão de estudo em tela dedicada, sem menus; uma pergunta por vez.                                                                                   |
| Reconhecer, diagnosticar e se recuperar de erros  | Mensagens de erro em português com a ação sugerida; geração com falha pode ser repetida; perguntas problemáticas podem ser sinalizadas.               |
| Ajuda e documentação                              | Página “Sobre” explica o método (prática de recuperação, espaçamento, intercalação e o SM-2) e dicas contextuais nas telas.                            |

Acessibilidade: navegação por teclado, rótulos acessíveis nos controles, gráficos acompanhados de tabela equivalente e cores de estado sempre com ícone e texto.

## 11. Qualidade e testes

| Nível                     | Ferramentas                | O que cobre                                                                                                                         |
| ------------------------- | -------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| Unitário (API)            | Vitest                     | SM-2 (sequências, limites, EF mínimo), intercalação, nota sugerida, retenção, divisão do texto, distribuição por Bloom, validação e fidelidade, correção. |
| Integração (API + banco)  | Vitest + Supertest + PostgreSQL | Autenticação, materiais e extração de arquivos, geração, sessões de estudo e agendamento, estatísticas, pesquisa, exportações, grupo de controle, grupos de estudo (convites, permissões, resumo de atividade, importação, transferência de responsabilidade, LGPD) e entrega do front-end (cache, 404). |
| Unitário (front-end)      | Vitest + Testing Library   | Formatação, cliente da API, reinserção de perguntas e tela de erro.                                                                 |
| Ponta a ponta             | Playwright                 | Cadastro → material → geração → sessão de estudo → progresso (desktop e celular); grupos de estudo com duas pessoas (criar, entrar pelo código, compartilhar e importar); painel e exportação do pesquisador; controle de acesso; grupo de controle; modo noturno. Roda com a API em modo produção, o que também verifica a CSP. |
| Análise estatística       | unittest (Python)          | Escolha dos testes, ANCOVA, SUS, kappa e relatório com dados simulados.                                                             |

A integração contínua (`.github/workflows/ci.yml`) executa formatação, verificação de tipos, todos os testes, o build e os testes de ponta a ponta a cada _push_.

## 12. Referências usadas na implementação

Além das referências do projeto (Roediger e Karpicke, 2006; Rohrer e Taylor, 2007; Auble e Franks, 1978; Woźniak, 1990; Open Spaced Repetition, 2023; Nielsen, 1994; Wei et al., 2022), a implementação usa as obras abaixo, que podem ser incluídas nas referências do TG:

- ANDERSON, L. W.; KRATHWOHL, D. R. (ed.). _A taxonomy for learning, teaching, and assessing_: a revision of Bloom's taxonomy of educational objectives. New York: Longman, 2001.
- BANGOR, A.; KORTUM, P.; MILLER, J. Determining what individual SUS scores mean: adding an adjective rating scale. _Journal of Usability Studies_, v. 4, n. 3, p. 114–123, 2009.
- BRIER, G. W. Verification of forecasts expressed in terms of probability. _Monthly Weather Review_, v. 78, n. 1, p. 1–3, 1950.
- BROOKE, J. SUS: a “quick and dirty” usability scale. In: JORDAN, P. W. et al. (ed.). _Usability evaluation in industry_. London: Taylor & Francis, 1996. p. 189–194.
- COHEN, J. Weighted kappa: nominal scale agreement with provision for scaled disagreement or partial credit. _Psychological Bulletin_, v. 70, n. 4, p. 213–220, 1968.

## Apêndice: rotas da API

Todas as rotas ficam sob `/api` e, exceto as de autenticação, exigem sessão. Respostas de erro seguem o formato `{ "error": { "code", "message", "details" } }`.

| Grupo           | Rotas                                                                                                                                                                                                                                                                                     |
| --------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Saúde           | `GET /health` (banco e IA) · `GET /health/live` (leve, sem banco)                                                                                                                                                                                                                                                                             |
| Autenticação    | `GET /auth/config` · `POST /auth/register` · `POST /auth/login` · `POST /auth/logout` · `GET /auth/me`                                                                                                                                                                                    |
| Conta           | `PATCH /me` · `POST /me/password` · `GET /me/export` · `DELETE /me`                                                                                                                                                                                                                       |
| Materiais       | `GET /materials` · `POST /materials` · `POST /materials/extract` · `GET /materials/:id` · `PATCH /materials/:id` · `DELETE /materials/:id` · `POST /materials/:id/generate`                                                                                                               |
| Geração         | `GET /generation/options` · `GET /generation-jobs/:id`                                                                                                                                                                                                                                    |
| Perguntas       | `GET /cards` · `POST /cards` · `POST /cards/bulk` · `GET /cards/:id` · `PATCH /cards/:id` · `DELETE /cards/:id` · `POST /cards/:id/flag` · `POST /cards/:id/unflag` · `POST /cards/:id/reset`                                                                                             |
| Estudo          | `GET /study/summary` · `GET /study/sessions` · `POST /study/sessions` · `GET /study/sessions/:id` · `GET /study/sessions/:id/queue` · `POST /study/sessions/:id/answers` · `POST /study/sessions/:id/finish` · `POST /study/reviews/:id/rate`                                             |
| Estatísticas    | `GET /stats/overview` · `/history` · `/forecast` · `/breakdown` · `/intervals` · `/calibration` · `/calendar` · `/day`                                                                                                                                                                     |
| Grupos de estudo | `GET /groups` · `POST /groups` · `POST /groups/join` · `GET /groups/:id` · `PATCH /groups/:id` · `DELETE /groups/:id` · `POST /groups/:id/invite-code` · `POST /groups/:id/leave` · `DELETE /groups/:id/members/:userId` · `POST /groups/:id/materials` · `DELETE /groups/:id/materials/:shareId` · `POST /groups/:id/materials/:shareId/import` (indisponíveis para o grupo de controle) |
| Participante    | `GET /sus` · `POST /sus` · `GET /tests` · `POST /tests/:assignmentId/start` · `POST /tests/attempts/:attemptId/submit`                                                                                                                                                                     |
| Avaliação       | `GET /research/evaluation/next` · `GET /research/evaluation/progress` · `POST /research/evaluation` (avaliador ou pesquisador)                                                                                                                                                            |
| Pesquisa        | `GET /research/overview` · `GET /research/participants` · `PATCH /research/participants/:id` · `GET /research/evaluation/summary` · `GET /research/materials` · `PATCH /research/materials/:id/evaluation-pool` · `GET /research/export/:dataset` · testes: `GET/POST /research/tests`, `GET/PATCH/DELETE /research/tests/:id`, `POST /research/tests/:id/items`, `PATCH/DELETE /research/tests/:id/items/:itemId`, `POST /research/tests/:id/assignments`, `PATCH/DELETE /research/assignments/:id`, `GET /research/attempts/:id`, `PATCH /research/test-answers/:id` (somente pesquisador) |
