# Análise estatística da validação

Script que transforma os dados exportados no **Painel da pesquisa** em um relatório com tabelas e gráficos para o capítulo de resultados do trabalho.

## Como usar

1. No painel da pesquisa, aba **Exportar dados**, baixe os CSVs (pelo menos `testes`, `sus`, `revisoes`, `avaliacoes` e `geracoes`) e coloque-os em uma pasta, por exemplo `exportacao/`. Os nomes baixados (`engrama-revisoes-AAAA-MM-DD.csv`) são reconhecidos automaticamente.
2. Instale as dependências (Python 3.10+):

   ```bash
   pip install -r requirements.txt
   ```

3. Rode a análise:

   ```bash
   python analise.py --dados exportacao --saida resultado
   ```

4. Abra `resultado/relatorio.md`. Os gráficos ficam em `resultado/graficos/` e os escores de cada participante em `resultado/retencao_por_participante.csv`.

O script considera apenas os participantes com grupo definido no painel: os testes de retenção e o SUS de ambos os grupos e, nos registros de uso, só o grupo experimental (o único que usa as sessões de estudo durante a pesquisa). Contas de piloto ou de teste sem grupo ficam de fora, e o relatório informa quantas foram excluídas.

Para conferir o script: `python -m unittest test_analise.py` (usa dados simulados só para teste).

Para ver um relatório completo antes do estudo, rode `npm run db:seed` na raiz do projeto, entre com a conta de pesquisador de demonstração (`pesquisa@engrama.app` / `pesquisa1234`), exporte os CSVs e rode o script sobre eles. O _seed_ cria participantes e testes **fictícios** — o relatório serve só para conhecer o formato.

## O que o relatório contém

| Seção | Conteúdo | Relação com o projeto |
|---|---|---|
| 1. Retenção | Descritivas do pré-teste, do pós-teste e do ganho por grupo; pré × pós em cada grupo (t pareado ou Wilcoxon); experimental × controle no pós-teste e no ganho (t de Welch ou Mann-Whitney); ANCOVA pós ~ grupo + pré | Hipótese central e variável dependente principal (seção 6.3) |
| 2. Usabilidade | Pontuação SUS por grupo e por item, com a classificação de Bangor et al. (2009) | Instrumento de usabilidade (seção 6.2, etapa 6) |
| 3. Logs | Acertos por participante, por nível de Bloom, por dificuldade e por tipo; aderência ao calendário; evolução semanal dos intervalos; calibração da retenção estimada (escore de Brier) | “Logs automáticos” previstos na etapa 6 |
| 4. Qualidade das perguntas | Médias de relevância, fidelidade, clareza e dificuldade; concordância com o nível de Bloom; kappa ponderado entre avaliadores; correlação entre a fidelidade automática e a dos especialistas | Avaliação por especialistas (etapa 3) |
| 5. Geração | Perguntas pedidas, criadas e descartadas, sucesso, latência e tokens por modelo | Desempenho do módulo de LLM |

## Escolha dos testes

- **Normalidade**: Shapiro-Wilk (α = 0,05). Com menos de 3 observações a normalidade não é testável e o script usa a versão não paramétrica.
- **Dentro do grupo (pré × pós)**: t pareado se as diferenças forem normais; senão, Wilcoxon dos postos sinalizados.
- **Entre grupos**: t de Welch (não supõe variâncias iguais) se ambos os grupos forem normais; senão, Mann-Whitney U.
- **Tamanhos de efeito**: d_z (pareado), g de Hedges (independente) ou correlação rank-bisserial (não paramétricos). Referências de interpretação: 0,2/0,5/0,8 para d e g; 0,1/0,3/0,5 para r.

## Cuidados metodológicos

- **Amostra pequena**: com 5 a 10 participantes, um resultado não significativo não prova ausência de efeito. Apresente o estudo como **piloto** e discuta os tamanhos de efeito e seus intervalos.
- **Pós-teste independente das perguntas de estudo**: os itens dos testes de retenção são gerados separadamente e com formulação diferente das perguntas praticadas, para não favorecer artificialmente o grupo experimental. Revise os itens antes de liberar o teste.
- **Sem gabarito para o participante**: a plataforma não mostra as respostas corretas dos testes de retenção, pois isso seria uma intervenção de aprendizagem (o próprio efeito de teste).
- **Mesmo material nos dois grupos**: crie o teste a partir do material escolhido e atribua-o à dupla experimental/controle que estuda o mesmo conteúdo.
- **Ética**: pesquisas com seres humanos, com pré/pós-teste e grupo de controle, normalmente exigem TCLE e apreciação por Comitê de Ética (Plataforma Brasil). Confirme com o orientador antes de recrutar participantes.
