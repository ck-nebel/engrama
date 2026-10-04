# Coorte simulada (200 estudantes)

> **Atenção: dados sintéticos.** Nada aqui corresponde a pessoas reais. Os efeitos observados
> decorrem dos pressupostos do modelo e servem para ilustrar o protocolo de validação e testar o
> pipeline de análise — não são evidência empírica da eficácia da plataforma.

| Arquivo | O que faz |
| --- | --- |
| `simular_coorte.py` | Gera a coorte (100 presenciais e 100 EAD; 100 no grupo experimental, 50 deles em 10 grupos de estudo; 100 no controle) no **mesmo formato das exportações CSV da plataforma**, em `dados/`. O agendamento reproduz o SM-2 e a nota sugerida da plataforma; a memória de cada estudante segue o modelo DSR do FSRS-5 (py-fsrs). Os parâmetros ficam em `dados/parametros.json`. |
| `analise_complementar.py` | Moderação pela modalidade (presencial × EAD), engajamento com e sem grupos de estudo, SUS por subgrupo, calibração e os gráficos do TG, em `resultado_complementar/`. |
| `replicas.py` | Análise de sensibilidade: 100 réplicas com sementes diferentes (distribuição do efeito e poder empírico). |

```bash
pip install -r ../requirements.txt fsrs==6.3.2
python simular_coorte.py                       # semente padrão 20260803
python ../analise.py --dados dados --saida resultado   # o mesmo script usado com dados reais
python analise_complementar.py
python replicas.py --n 100
```

Principais pressupostos (detalhados no apêndice C do TG): leitura inicial fraca (estabilidade
inicial do FSRS para a nota "Again"); releitura modelada como reexposição sem recuperação
(κ = 0,3); 4 dos 20 itens do teste tratam de conceitos não praticados; fator de transferência
τ = 0,9; probabilidade diária de estudo média de 60% (−4 p.p. na EAD, +10 p.p. com grupo de estudo).
