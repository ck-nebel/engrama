# Alterações da versão final do TG

Resumo do que foi acrescentado ao projeto para a versão final do Trabalho de Graduação. Todas as
alterações estão cobertas por testes automatizados (135 de unidade e integração na API, 28 no
front-end, 6 arquivos de testes de ponta a ponta executados no computador e no celular e 8 da
análise em Python).

## Grupos de estudo (engajamento da comunidade)

- API: módulo `apps/api/src/modules/groups/` (criar, entrar por código de convite, meta semanal
  cooperativa, resumo de atividade dos últimos 7 dias, compartilhar e importar materiais,
  transferência de responsável, limites de 50 membros e 20 grupos por pessoa).
- Banco: migração `apps/api/drizzle/0001_study_groups.sql`.
- Interface: `apps/web/src/pages/groups/` e item "Grupos" no menu (oculto para o grupo de controle).
- Pesquisa: o grupo de controle não acessa os grupos (`403 control_group`); `participantes.csv`
  ganhou a coluna `grupos_estudo`.
- Testes: `tests/integration/groups.test.ts`, `tests/unit/groups.test.ts`, `e2e/grupos.spec.ts`.
- Dados de demonstração: grupo "Grupo de estudos – ADS 2026" com cinco colegas fictícios.

## Modalidade do curso (incentivo à EAD)

- Campo opcional `course_modality` (`presencial` ou `ead`) no usuário — migração
  `apps/api/drizzle/0002_course_modality.sql`.
- Informado no cadastro ou nas Configurações; exibido na lista de participantes do painel da
  pesquisa; exportado na coluna `modalidade` de `participantes.csv`.
- Permite estratificar o sorteio dos grupos e testar a moderação pela modalidade.

## Pesquisa e análise

- Faixas do SUS pelos adjetivos de Bangor, Kortum e Miller (2009): péssimo, ruim, razoável (OK),
  bom e excelente (`sus.ts` e `research/analise.py`).
- Orientação de análise do painel atualizada para o delineamento de 200 participantes (ANCOVA).
- `research/simulacao/`: coorte simulada de 200 estudantes (100 presenciais e 100 EAD), análise
  complementar (modalidade, grupos de estudo, calibração, gráficos do TG) e análise de
  sensibilidade com 100 réplicas. **Os dados são sintéticos** e não representam pessoas reais.

## Documentação

- `docs/arquitetura.md` (seção 8 e modelo de dados), `docs/dicionario-de-dados.md`.
- Diagramas UML em PlantUML (`docs/diagramas/`) e imagens do TG (`docs/img/tg/`).
- `scripts/capturar-telas.mjs`: refaz todas as capturas de tela do TG.

## Como atualizar um ambiente existente

```bash
npm install
npm run db:migrate   # aplica as migrações 0001 e 0002
npm test && npm run build && npm run e2e
```
