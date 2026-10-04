# Dicionário de dados das exportações

Arquivos CSV (UTF-8 com BOM, separador vírgula) baixados em **Painel da pesquisa → Exportar dados**.
Os participantes aparecem apenas pelo código pseudonimizado. Datas estão em UTC (ISO 8601).

> Gerado automaticamente por `npm run docs:data-dictionary -w apps/api`.

## Participantes — `participantes.csv`

| Coluna | Descrição |
|---|---|
| `participante` | Código pseudonimizado do participante |
| `papel` | student (estudante), evaluator (avaliador) ou researcher (pesquisador) |
| `grupo` | experimental, control ou vazio |
| `modalidade` | Modalidade do curso informada pelo participante: presencial, ead ou vazio (não informada) |
| `cadastrado_em` | Data/hora do cadastro (UTC) |
| `consentimento_em` | Data/hora do aceite do termo de consentimento (UTC) |
| `ultimo_acesso` | Última atividade registrada (UTC) |
| `materiais` | Quantidade de materiais enviados |
| `cartoes` | Quantidade de perguntas (cartões) |
| `revisoes` | Respostas avaliadas na primeira tentativa (sem repetições do mesmo dia e sem prática livre) |
| `taxa_acerto` | Proporção de respostas com nota ≥ 3 (0–1) |
| `pontualidade` | Proporção de revisões agendadas feitas no dia previsto (0–1) |
| `dias_com_estudo` | Número de dias distintos com revisões |
| `sus` | Pontuação SUS mais recente (0–100) |
| `teste_pre` | Pontuação média no pré-teste de retenção (0–1) |
| `teste_pos` | Pontuação média no pós-teste de retenção (0–1) |
| `grupos_estudo` | Quantidade de grupos de estudo (recurso colaborativo) de que o participante faz parte no momento da exportação — não confundir com a coluna grupo |

## Revisões (log de respostas) — `revisoes.csv`

| Coluna | Descrição |
|---|---|
| `participante` | Código do participante |
| `grupo` | Grupo do participante |
| `revisao_id` | Identificador da resposta |
| `cartao_id` | Identificador da pergunta |
| `sessao_id` | Identificador da sessão de estudo |
| `material_id` | Identificador do material |
| `respondido_em` | Momento da resposta (UTC) |
| `avaliado_em` | Momento em que a nota 0–5 foi confirmada (UTC) |
| `tipo_questao` | multiple_choice, true_false ou short_answer |
| `nivel_bloom` | Nível da Taxonomia de Bloom revisada |
| `dificuldade` | Dificuldade estimada pelo gerador (1–5) |
| `cartao_novo` | true se foi o primeiro contato com a pergunta |
| `repeticao_mesmo_dia` | true se foi repetição no mesmo dia (passo 7 do SM-2; não altera o agendamento) |
| `pratica_livre` | true se foi prática livre (não altera o agendamento) |
| `desistiu` | true se o participante clicou em "Não sei" |
| `correta_auto` | Correção automática (true/false; vazio = autoavaliação) |
| `metodo_correcao` | exact (objetiva), llm, heuristic ou self (autoavaliação) |
| `pontuacao_correcao` | Pontuação da correção (0–1; crédito parcial nas abertas) |
| `tempo_resposta_ms` | Tempo entre exibir a pergunta e responder (ms) |
| `nota_sugerida` | Nota 0–5 sugerida pelo sistema |
| `nota` | Nota 0–5 confirmada pelo participante (qualidade do SM-2) |
| `repeticoes_antes` | Repetições bem-sucedidas consecutivas antes da revisão (n) |
| `ef_antes` | Fator de facilidade antes da revisão |
| `intervalo_antes` | Intervalo (dias) antes da revisão |
| `repeticoes_depois` | Repetições após a revisão |
| `ef_depois` | Fator de facilidade após a revisão |
| `intervalo_depois` | Novo intervalo agendado (dias) |
| `vencimento_anterior` | Data em que a pergunta estava agendada (UTC) |
| `proximo_vencimento` | Próxima data agendada (UTC) |
| `dias_atraso` | Dias de atraso em relação à data agendada (aderência ao calendário) |
| `recordacao_prevista` | Probabilidade de recordação estimada no momento da revisão (0–1) |

## Sessões de estudo — `sessoes.csv`

| Coluna | Descrição |
|---|---|
| `participante` | Código do participante |
| `grupo` | Grupo do participante |
| `sessao_id` | Identificador da sessão |
| `modo` | scheduled (agendada) ou practice (prática livre) |
| `inicio` | Início da sessão (UTC) |
| `fim` | Encerramento da sessão (UTC; vazio se abandonada) |
| `cartoes_planejados` | Perguntas na fila intercalada da sessão |
| `respondidas` | Respostas avaliadas na primeira tentativa |
| `acertos` | Respostas com nota ≥ 3 |
| `repeticoes_mesmo_dia` | Repetições no mesmo dia (re-drill) |
| `tempo_resposta_total_ms` | Soma dos tempos de resposta (ms) |

## Cartões (perguntas) — `cartoes.csv`

| Coluna | Descrição |
|---|---|
| `participante` | Código do dono da pergunta |
| `grupo` | Grupo do participante |
| `cartao_id` | Identificador da pergunta |
| `material_id` | Identificador do material |
| `geracao_id` | Identificador da geração (LLM) que criou a pergunta |
| `origem` | llm, demo (heurística) ou user (criada pelo participante) |
| `tipo` | Tipo de pergunta |
| `nivel_bloom` | Nível da Taxonomia de Bloom |
| `dificuldade` | Dificuldade estimada (1–5) |
| `topico` | Rótulo de tópico usado na intercalação |
| `fidelidade_automatica` | Grau em que o trecho citado foi localizado no material (0–1) |
| `status` | active ou suspended |
| `sinalizada` | true se o participante sinalizou problema |
| `motivo_sinalizacao` | Motivo informado |
| `repeticoes` | Estado atual do SM-2: repetições |
| `ef` | Estado atual do SM-2: fator de facilidade |
| `intervalo_dias` | Estado atual do SM-2: intervalo |
| `revisoes` | Total de revisões que alteraram o agendamento |
| `lapsos` | Esquecimentos após já ter aprendido |
| `criado_em` | Criação da pergunta (UTC) |
| `pergunta` | Enunciado |
| `resposta` | Resposta correta/modelo |

## Questionário SUS — `sus.csv`

| Coluna | Descrição |
|---|---|
| `participante` | Código do participante |
| `grupo` | Grupo do participante |
| `respondido_em` | Momento da resposta (UTC) |
| `q1` | Item 1 do SUS (1 = discordo totalmente … 5 = concordo totalmente) |
| `q2` | Item 2 do SUS (1 = discordo totalmente … 5 = concordo totalmente) |
| `q3` | Item 3 do SUS (1 = discordo totalmente … 5 = concordo totalmente) |
| `q4` | Item 4 do SUS (1 = discordo totalmente … 5 = concordo totalmente) |
| `q5` | Item 5 do SUS (1 = discordo totalmente … 5 = concordo totalmente) |
| `q6` | Item 6 do SUS (1 = discordo totalmente … 5 = concordo totalmente) |
| `q7` | Item 7 do SUS (1 = discordo totalmente … 5 = concordo totalmente) |
| `q8` | Item 8 do SUS (1 = discordo totalmente … 5 = concordo totalmente) |
| `q9` | Item 9 do SUS (1 = discordo totalmente … 5 = concordo totalmente) |
| `q10` | Item 10 do SUS (1 = discordo totalmente … 5 = concordo totalmente) |
| `pontuacao_sus` | Pontuação SUS (0–100) |
| `comentario` | Comentário livre |

## Avaliação das perguntas por especialistas — `avaliacoes.csv`

| Coluna | Descrição |
|---|---|
| `avaliador` | Código do especialista |
| `cartao_id` | Pergunta avaliada |
| `tipo` | Tipo de pergunta |
| `nivel_bloom` | Nível de Bloom atribuído pelo gerador |
| `dificuldade` | Dificuldade estimada pelo gerador |
| `fidelidade_automatica` | Verificação automática de fidelidade (0–1) |
| `relevancia` | Relevância semântica (1–5) |
| `fidelidade` | Fidelidade ao texto (1–5) |
| `clareza` | Clareza (1–5) |
| `adequacao_dificuldade` | Adequação da dificuldade (1–5) |
| `concorda_bloom` | true se o especialista concorda com o nível de Bloom |
| `bloom_sugerido` | Nível sugerido pelo especialista (se discordou) |
| `comentario` | Comentário |
| `avaliado_em` | Momento da avaliação (UTC) |

## Testes de retenção — tentativas — `testes.csv`

| Coluna | Descrição |
|---|---|
| `participante` | Código do participante |
| `grupo` | Grupo do participante |
| `teste_id` | Identificador do teste de retenção |
| `teste` | Título do teste |
| `fase` | pre ou post |
| `iniciado_em` | Início (UTC) |
| `enviado_em` | Envio (UTC; vazio se não concluído) |
| `itens` | Número de itens |
| `pontuacao` | Proporção de acertos (0–1), com crédito parcial nas abertas |

## Testes de retenção — respostas por item — `testes_itens.csv`

| Coluna | Descrição |
|---|---|
| `participante` | Código do participante |
| `grupo` | Grupo do participante |
| `teste_id` | Identificador do teste |
| `fase` | pre ou post |
| `item_id` | Identificador do item |
| `posicao` | Posição do item no teste |
| `tipo` | Tipo de item |
| `nivel_bloom` | Nível de Bloom do item |
| `correta` | true se correta |
| `pontuacao` | Pontuação do item (0–1) |
| `metodo_correcao` | exact, llm, heuristic ou self |
| `corrigido_manualmente` | true se o pesquisador ajustou a nota |

## Gerações de perguntas (LLM) — `geracoes.csv`

| Coluna | Descrição |
|---|---|
| `geracao_id` | Identificador da geração |
| `participante` | Código de quem solicitou |
| `material_id` | Material de origem |
| `provedor` | Provedor de LLM (openai, anthropic, gemini, openai-compatible ou demo) |
| `modelo` | Modelo utilizado |
| `versao_prompt` | Versão do prompt de geração |
| `status` | succeeded ou failed |
| `solicitadas` | Perguntas pedidas |
| `criadas` | Perguntas aceitas e gravadas |
| `rejeitadas` | Perguntas descartadas pela validação |
| `motivos_rejeicao` | Contagem por motivo de descarte (JSON) |
| `niveis_bloom` | Níveis pedidos (separados por |) |
| `tipos` | Tipos pedidos (separados por |) |
| `dificuldade` | Dificuldade efetivamente pedida ao modelo (após a adaptação) |
| `tokens_entrada` | Tokens de entrada consumidos |
| `tokens_saida` | Tokens de saída consumidos |
| `latencia_ms` | Tempo total das chamadas ao modelo (ms) |
| `criado_em` | Início (UTC) |
| `concluido_em` | Fim (UTC) |
| `erro` | Mensagem de erro, se houver |
