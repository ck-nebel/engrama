# Protocolo de validação com a plataforma

Roteiro para conduzir a 6ª etapa do projeto (“Validação com usuários”) usando os recursos da plataforma: recrutamento de 5 a 10 participantes, três semanas de uso, pré-teste e pós-teste de retenção, grupo de controle, questionário SUS, logs automáticos e avaliação das perguntas por especialistas (seções 6.2 e 6.3 do projeto).

> Este é um guia operacional. As decisões metodológicas finais (tamanho dos grupos, número de itens dos testes, critérios de inclusão) devem ser combinadas com o orientador.

## Sumário

1. [Desenho do estudo](#1-desenho-do-estudo)
2. [Preparação](#2-preparação)
3. [Recrutamento e formação dos grupos](#3-recrutamento-e-formação-dos-grupos)
4. [Pré-teste](#4-pré-teste)
5. [Período de uso (3 semanas)](#5-período-de-uso-3-semanas)
6. [Pós-teste, SUS e entrevistas](#6-pós-teste-sus-e-entrevistas)
7. [Avaliação das perguntas por especialistas](#7-avaliação-das-perguntas-por-especialistas)
8. [Exportação e análise](#8-exportação-e-análise)
9. [Encerramento](#9-encerramento)
10. [Métricas registradas](#10-métricas-registradas)
11. [Roteiro sugerido de entrevista](#11-roteiro-sugerido-de-entrevista)

## 1. Desenho do estudo

| Momento                     | Grupo experimental                                   | Grupo de controle                                            | Na plataforma                                 |
| --------------------------- | ---------------------------------------------------- | ------------------------------------------------------------ | --------------------------------------------- |
| Início (dia 0)              | Aceite do termo, cadastro, envio do material, pré-teste | Aceite do termo, cadastro, envio do material, pré-teste      | Teste de retenção na fase **Pré**             |
| Semanas 1 a 3               | Estuda com a plataforma (idealmente todos os dias)   | Estuda o mesmo material com os métodos habituais             | Logs de cada resposta e sessão                |
| Fim da semana 3             | Questionário SUS e entrevista                        | —                                                            | Questionário “Avaliar a plataforma”           |
| 1 semana após o fim do uso  | Pós-teste                                            | Pós-teste                                                    | Teste de retenção na fase **Pós**             |
| Depois                      | —                                                    | Acesso completo liberado (lista de espera)                   | Exportação dos dados                          |

- **Variável dependente principal**: taxa de retenção no pós-teste, aplicado uma semana após o fim do uso (proporção de acertos), como define a seção 6.3. O relatório também analisa o ganho (pós − pré) e uma ANCOVA com o pré-teste como covariável.
- **Hipótese nula**: não há diferença entre o grupo que usou a plataforma e o grupo de controle.
- **Atenção ao cronograma**: três semanas de uso mais uma semana até o pós-teste ocupam quatro semanas; no cronograma do projeto a validação tem três (semanas 21 a 23). Vale ajustar o cronograma — por exemplo, começar o recrutamento na semana 20 ou aplicar o pós-teste na semana 24, junto com o início da análise.

## 2. Preparação

### 2.1 Ética e consentimento

- Pesquisas com seres humanos que envolvem testes, questionários e grupo de controle normalmente precisam de aprovação de um Comitê de Ética em Pesquisa (CEP), pela Plataforma Brasil (Resoluções CNS nº 466/2012 e nº 510/2016). Confirme com o orientador antes de recrutar e reserve prazo para a tramitação.
- A página de termo da plataforma (`/termos`) é um **modelo** em [`apps/web/src/pages/TermsPage.tsx`](../apps/web/src/pages/TermsPage.tsx): complete os nomes e contatos marcados com `[inserir …]` e deixe o texto igual ao do TCLE aprovado. O aceite fica registrado com data e hora (`consentimento_em` na exportação).
- O termo precisa informar que os textos enviados são processados por um serviço de IA de terceiros (ou use um modelo local, via Ollama, se isso for um problema) e que os participantes podem ser designados a um grupo de controle.

### 2.2 Servidor e configuração

1. Publique a plataforma com HTTPS seguindo o [guia de implantação](implantacao.md) e ative o backup diário do banco.
2. No `.env` do servidor:
   - `RESEARCHER_EMAILS=seu-email@…` — o cadastro com esse e-mail recebe o papel de pesquisador;
   - `INVITE_CODE=…` — código que os participantes informam no cadastro (impede cadastros de fora do estudo);
   - `LLM_PROVIDER`, `LLM_API_KEY` (e, se quiser, `LLM_MODEL`) — o provedor de IA.
3. Cadastre-se com o e-mail de pesquisador e confira o **Painel da pesquisa**.
4. Rode `llm:check` com dois ou três textos parecidos com os que os participantes vão usar e leia as perguntas geradas. Se precisar ajustar o prompt, altere `apps/api/src/modules/generation/prompts.ts` e incremente `PROMPT_VERSION`.
5. Fixe o modelo em `LLM_MODEL` e não o troque durante o estudo — todos os participantes devem receber perguntas do mesmo modelo e da mesma versão do prompt (ambos ficam registrados em cada geração).

### 2.3 Ensaio do fluxo do pesquisador

Num ambiente de teste (seu computador, **nunca o servidor do estudo**), rode `npm run db:seed`: ele cria participantes fictícios nos dois grupos e um teste de retenção já respondido. Entre como `pesquisa@engrama.app` (senha `pesquisa1234`) e ensaie o fluxo completo — painel, testes, exportação e o script de análise — antes de ter dados reais.

### 2.4 Estudo-piloto

Antes do estudo, peça a uma ou duas pessoas que **não farão parte da amostra** que usem a plataforma por dois ou três dias: cadastro, envio de material, sessões, pré-teste de mentira. Anote dúvidas, tempo gasto por sessão e falhas. Depois, exclua essas contas (em **Configurações → Excluir conta**) ou deixe-as sem grupo: o script de análise considera apenas participantes com grupo definido.

## 3. Recrutamento e formação dos grupos

1. Divulgue o endereço da plataforma e o código de convite. Cada participante lê o termo, aceita e cria a conta; a plataforma gera um **código de participante** (ex.: `P-7F3KQ`), o único identificador usado nas exportações.
2. Cada participante escolhe o material que precisa estudar (a seção 6.2 prevê “material de escolha do próprio participante”) e o envia pela plataforma em **Materiais → Novo material**.
3. **Formação dos grupos** (aba **Participantes** do painel, coluna “Grupo”). Como o controle deve estudar “o mesmo material”, uma forma simples de cumprir o desenho é trabalhar em **pares**: dois participantes que estudam o mesmo conteúdo (mesma disciplina ou capítulo) e, dentro de cada par, um sorteio define quem fica no grupo experimental. Registre o sorteio.
4. Ao marcar o grupo **Controle**, a plataforma passa a mostrar a esse participante apenas os materiais e os testes: sessões de estudo, geração de perguntas, estatísticas e dicas sobre técnicas de estudo ficam indisponíveis (inclusive pela API), para não contaminar a condição de controle.

> Com 5 a 10 participantes, os grupos terão de 2 a 5 pessoas. O script de análise funciona com amostras pequenas, mas o resultado deve ser apresentado como **estudo-piloto**, com destaque aos tamanhos de efeito.

## 4. Pré-teste

1. No painel, aba **Testes de retenção → Novo teste**. Escolha a origem: o **material de um participante** ou um texto colado. Defina a quantidade de itens (por exemplo, 12 a 20), os tipos — a seção 6.3 prevê múltipla escolha e resposta curta — e os níveis de Bloom (por exemplo, de “lembrar” a “analisar”).
2. A plataforma gera os itens com a finalidade “avaliação”: independentes entre si e **diferentes das perguntas de estudo** daquele material, para que o pós-teste não favoreça o grupo experimental por repetir perguntas já praticadas.
3. **Revise cada item** na tela do teste: corrija ou exclua itens ambíguos, com mais de uma resposta possível ou que dependam de conhecimento externo. Esse é o momento de garantir a validade do instrumento.
4. Em **Atribuir a participantes**, atribua o teste aos dois participantes do par (experimental e controle).
5. Na tabela de participantes do teste, mude a **Etapa liberada** para **Pré**. O participante vê o aviso “Há um teste de pesquisa aguardando você” na tela inicial.
6. Depois que todos responderem, volte a etapa para **Fechado**.

O participante não vê o gabarito nem a correção dos testes: mostrar as respostas seria, em si, uma intervenção de aprendizagem (o próprio efeito de teste). Os mesmos itens são usados no pré e no pós-teste.

## 5. Período de uso (3 semanas)

- **Grupo experimental**: gera as perguntas do material (se ainda não gerou) e estuda pela sessão do dia. O ideal é uma sessão por dia; a plataforma agenda as revisões pelo SM-2 e intercala os conteúdos.
- **Grupo de controle**: estuda o mesmo material com os métodos habituais, fora da plataforma.
- **Acompanhamento** (aba **Participantes**): último acesso, número de revisões, taxa de acerto, pontualidade e dias com estudo de cada participante. A plataforma não envia lembretes; combine com os participantes um canal (WhatsApp, e-mail) e envie um lembrete a quem ficar dois ou mais dias sem acessar.
- **Não mude a configuração** (modelo de IA, versão do prompt, limites diários) durante o período.
- Anote qualquer ocorrência (falha, participante que viajou, material trocado): ela será útil na discussão dos resultados.

## 6. Pós-teste, SUS e entrevistas

1. **Fim da semana 3**: peça aos participantes do grupo experimental que respondam ao questionário **Avaliar a plataforma** (SUS, 10 itens com escala de 1 a 5 e campo de comentário). Se houver entrevistas, faça-as nesta semana (roteiro na seção 11).
2. **Uma semana depois**: mude a **Etapa liberada** do teste para **Pós** para todos os participantes (os dois grupos).
3. Em cada tentativa, confira a correção automática das respostas curtas e, se necessário, **corrija manualmente** — a alteração fica registrada com o autor. Faça essa conferência sem olhar o grupo do participante, se possível.
4. Feche o teste quando todos tiverem respondido.

## 7. Avaliação das perguntas por especialistas

A 3ª etapa prevê avaliar a qualidade das perguntas por especialistas, com critérios de relevância semântica, fidelidade ao texto e distribuição por nível cognitivo.

1. Convide dois ou mais especialistas no conteúdo (por exemplo, professores das disciplinas dos materiais). Eles se cadastram normalmente (com o código de convite).
2. Na aba **Participantes**, mude o papel deles para **Avaliador**.
3. Na aba **Avaliação das perguntas**, marque os materiais que entram na avaliação.
4. Cada avaliador acessa **Avaliar perguntas** e, para cada pergunta, dá notas de 1 a 5 para relevância semântica, fidelidade ao texto, clareza e adequação da dificuldade, e indica se concorda com o nível de Bloom atribuído (ou sugere outro).
5. Para medir a concordância entre avaliadores, garanta que **pelo menos duas pessoas avaliem as mesmas perguntas**. O painel mostra o progresso, e o relatório calcula o kappa ponderado.

## 8. Exportação e análise

1. Na aba **Exportar dados**, baixe os CSVs (todos usam apenas o código do participante). O significado de cada coluna está no [dicionário de dados](dicionario-de-dados.md).
2. Rode o script de análise:

   ```bash
   cd research
   pip install -r requirements.txt
   python analise.py --dados pasta-dos-csv --saida resultado
   ```

3. O relatório `resultado/relatorio.md` traz as tabelas e os gráficos para o capítulo de resultados: retenção (pré × pós em cada grupo, experimental × controle, ANCOVA), SUS, logs de uso, qualidade das perguntas e desempenho da geração. A escolha dos testes estatísticos está explicada em [research/README.md](../research/README.md).

## 9. Encerramento

- Retire os participantes do grupo de controle (grupo “Sem grupo”) para liberar o acesso completo, como forma de compensação (desenho de controle em lista de espera).
- Mude `REGISTRATION_OPEN=false` para encerrar novos cadastros.
- Guarde as exportações em local seguro e siga o que o TCLE prevê sobre a guarda e a exclusão dos dados. Os participantes podem excluir a própria conta em **Configurações**.

## 10. Métricas registradas

| Métrica prevista no projeto                  | Como é obtida                                                                                                                                                         |
| -------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Retenção de conteúdo (pré e pós-teste)       | Proporção de acertos na tentativa de cada fase; respostas curtas valem de 0 a 1 (crédito parcial), com possibilidade de correção manual (`testes.csv`, `testes_itens.csv`). |
| Taxa de acertos                              | Proporção de respostas com nota ≥ 3 na primeira tentativa de cada revisão, sem repetições do mesmo dia nem prática livre (`participantes.csv`, `revisoes.csv`).         |
| Distribuição de respostas por dificuldade    | Acertos por dificuldade estimada (1 a 5), por nível de Bloom e por tipo de pergunta (`revisoes.csv`).                                                                  |
| Aderência ao calendário                      | Pontualidade: proporção das revisões agendadas feitas no dia previsto; atraso em dias de cada revisão (`dias_atraso`).                                                  |
| Evolução dos intervalos                      | Intervalo definido pelo SM-2 após cada revisão, agrupado por semana do estudo (`revisoes.csv`).                                                                        |
| Usabilidade                                  | Pontuação SUS (0 a 100) e classificação por adjetivos de Bangor, Kortum e Miller (2009) (`sus.csv`).                                                                   |
| Qualidade das perguntas                      | Notas dos especialistas, concordância com o nível de Bloom e concordância entre avaliadores (`avaliacoes.csv`).                                                        |
| Desempenho da geração                        | Perguntas criadas e descartadas (com os motivos), latência e tokens por modelo (`geracoes.csv`).                                                                       |

## 11. Roteiro sugerido de entrevista

Sugestão de roteiro semiestruturado para os participantes do grupo experimental, ao fim do período de uso (15 a 20 minutos, com gravação apenas se autorizada no TCLE):

1. Como você costumava estudar antes de usar a plataforma?
2. Conte como foi uma sessão de estudo típica. O que funcionou bem e o que atrapalhou?
3. O que achou das perguntas geradas? Alguma pareceu errada, confusa, fácil ou difícil demais?
4. Como foi dar a nota de 0 a 5 depois de cada resposta? A nota sugerida ajudou?
5. Você seguiu o calendário de revisões? O que fez você estudar (ou não) nos dias previstos?
6. As perguntas misturadas de assuntos diferentes ajudaram ou atrapalharam?
7. Você sentiu que lembrava mais do conteúdo? Em que momentos percebeu isso?
8. O que mudaria na plataforma? Continuaria usando depois da pesquisa?

As respostas podem ser analisadas por análise de conteúdo com categorização temática, como prevê a seção 6.3.
