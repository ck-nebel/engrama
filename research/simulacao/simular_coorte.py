#!/usr/bin/env python3
"""
Simulação de uma coorte de 200 estudantes para exercitar o protocolo de
validação e o pipeline de análise da plataforma Engrama.

ATENÇÃO — DADOS SIMULADOS
    Tudo o que este script gera é sintético: não há pessoas reais por trás
    dos registros. Os efeitos que aparecem na análise decorrem dos
    pressupostos do modelo (documentados abaixo e gravados em
    `parametros.json`); eles ilustram o comportamento esperado do protocolo
    e servem para validar o pipeline de análise, mas NÃO são evidência
    empírica da eficácia da plataforma.

Delineamento simulado (espelha docs/validacao.md, ampliado para N = 200):
    * 200 estudantes de graduação: 100 de cursos presenciais e 100 de EAD;
    * 10 materiais de estudo (30 unidades de conteúdo cada); cada material é
      estudado por 20 estudantes (10 presenciais e 10 EAD);
    * randomização estratificada (material × modalidade): 100 no grupo
      experimental (usa a plataforma) e 100 no controle (métodos habituais);
    * dentro do grupo experimental, 50 estudantes sorteados participam de
      10 grupos de estudo de 5 membros (meta semanal de 4 dias) e 50 estudam
      individualmente;
    * dia 0: pré-teste (20 itens) e leitura inicial do material;
      dias 0–20: período de estudo (3 semanas); dia 21: questionário SUS;
      dia 28: pós-teste (mesmos 20 itens, uma semana após o fim do período).

Modelo de memória (o "estado verdadeiro" de cada estudante × unidade):
    modelo DSR (dificuldade, estabilidade, recuperabilidade) do FSRS com os
    parâmetros padrão da versão FSRS-5 (py-fsrs 5.1.3), executado pela
    biblioteca py-fsrs 6.3.2 (w19 = 0 e w20 = 0,5 reproduzem o FSRS-5). A
    recuperabilidade é R(t) = (1 + 19/81 · t/S)^(−0,5) — a mesma curva que a
    plataforma usa para exibir a retenção estimada. A leitura inicial do
    material cria uma memória fraca (estabilidade inicial do FSRS para a nota
    "Again"), ajustada pela habilidade do estudante e pela dificuldade da
    unidade de conteúdo.

Grupo experimental: cada dia de estudo reproduz o que a plataforma faz —
    revisões vencidas + até 20 perguntas novas por dia; nota sugerida pelo
    porte fiel de `quality.ts`; agendamento pelo porte fiel de `sm2.ts`;
    repetição no mesmo dia (re-drill) das respostas com nota < 4; e a
    "retenção estimada" exibida pela plataforma (`retention.ts`), usada na
    análise de calibração.

Grupo de controle: sessões de releitura do material (estratégia habitual,
    segundo Karpicke, Butler e Roediger, 2009), mais frequentes perto do fim
    do período. A releitura é modelada como reexposição sem recuperação:
    S' = S + KAPPA · S0 · (1 + 2 · (1 − R)) — ganho pequeno, maior quando a
    unidade já estava parcialmente esquecida (efeito de espaçamento).

Cobertura do teste: 16 dos 20 itens do teste tratam de conceitos também
    cobertos pelas perguntas praticadas; 4 tratam de conceitos do material que
    não viraram perguntas (só lidos). Os itens do teste têm redação diferente
    das perguntas praticadas (fator de transferência TAU).

Os valores de KAPPA, TAU e dos parâmetros de engajamento foram escolhidos
    para que a vantagem simulada do grupo experimental tenha a ordem de
    grandeza relatada nas metanálises do efeito de teste (g ≈ 0,5–0,6;
    Rowland, 2014; Adesope et al., 2017) — ou seja, o tamanho do efeito é um
    PRESSUPOSTO da simulação, não um achado.

Uso:
    python simular_coorte.py            # grava em ./dados
    python simular_coorte.py --semente 7 --saida outra_pasta
"""
from __future__ import annotations

import argparse
import csv
import json
import math
import uuid
from dataclasses import asdict, dataclass, field
from datetime import datetime, timedelta, timezone
from pathlib import Path

import numpy as np
from fsrs import Rating, Scheduler

# ---------------------------------------------------------------------------
# Parâmetros
# ---------------------------------------------------------------------------


@dataclass
class Parametros:
    semente: int = 20260803
    n_estudantes: int = 200
    n_materiais: int = 10
    unidades_por_material: int = 30
    itens_teste: int = 20  # 12 múltipla escolha, 4 V/F, 4 resposta curta
    dia_zero: str = "2026-08-03"  # segunda-feira (datas nominais)
    dias_estudo: int = 21
    dia_pos_teste: int = 28
    dia_sus: int = 21
    fuso_utc_offset_h: int = -3
    # Memória (em unidades do FSRS-6)
    prob_conhecimento_previo_logit: float = -1.9
    efeito_habilidade_estabilidade: float = 0.45
    efeito_dificuldade_estabilidade: float = 0.35
    multiplicador_conhecimento_previo: float = 6.0
    efeito_habilidade_recordacao: float = 0.30
    fator_transferencia_teste: float = 0.90  # TAU: itens do teste têm redação diferente das perguntas praticadas
    kappa_releitura: float = 0.3  # KAPPA
    conceitos_nao_praticados_no_teste: int = 4
    # Engajamento no grupo experimental
    prob_estudo_media: float = 0.60
    prob_estudo_concentracao: float = 8.0
    efeito_ead_prob_estudo: float = -0.04
    efeito_grupo_estudo_prob: float = 0.10
    dp_efeito_aleatorio_grupo: float = 0.05
    queda_semanal_prob: float = 0.03
    ajuste_fim_de_semana: float = -0.05
    risco_abandono_dia: float = 0.010
    risco_abandono_dia_grupo: float = 0.005
    acrescimo_risco_abandono_ead: float = 0.003
    novas_por_dia: int = 20
    prob_confirma_nota: float = 0.85
    # Releitura no grupo de controle (probabilidade diária por período)
    releitura_dias_1_13: float = 0.10
    releitura_dias_14_17: float = 0.15
    releitura_dias_18_20: float = 0.30
    # Adesão aos instrumentos
    prob_faz_pos_teste: float = 0.95
    prob_responde_sus: float = 0.93
    prob_responde_sus_quem_abandonou: float = 0.60
    # SUS (escala Likert 1–5)
    sus_media_itens_positivos: float = 3.9
    sus_media_itens_negativos: float = 2.0
    sus_carga_satisfacao: float = 0.75
    sus_ruido: float = 0.55
    # Avaliação por especialistas
    n_avaliadores: int = 3
    perguntas_avaliadas_por_material: int = 12
    fsrs_versao: str = "FSRS-5 (parâmetros padrão do py-fsrs 5.1.3) executado com py-fsrs 6.3.2"
    notas: list[str] = field(
        default_factory=lambda: [
            "Dados sintéticos: não representam pessoas reais.",
            "Os efeitos resultam dos pressupostos do modelo; servem para ilustrar o protocolo e validar a análise.",
        ]
    )


P = Parametros()
# Parâmetros padrão do FSRS-5 (py-fsrs 5.1.3) + w19 = 0 e w20 = 0,5 (curva do FSRS-5)
FSRS5_PADRAO = (
    0.40255, 1.18385, 3.173, 15.69105, 7.1949, 0.5345, 1.4604, 0.0046, 1.54575, 0.1192,
    1.01925, 1.9395, 0.11, 0.29605, 2.2698, 0.2315, 2.9898, 0.51655, 0.6621,
)
FSRS = Scheduler(parameters=FSRS5_PADRAO + (0.0, 0.5))
DECAY = FSRS._DECAY
FACTOR = FSRS._FACTOR

BLOOM = ["remember", "understand", "apply", "analyze", "evaluate", "create"]
BLOOM_PESOS = [0.25, 0.30, 0.20, 0.15, 0.07, 0.03]
TIPOS = ["multiple_choice", "true_false", "short_answer"]
TIPOS_PESOS = [0.50, 0.20, 0.30]
TESTE_TIPOS = ["multiple_choice"] * 12 + ["true_false"] * 4 + ["short_answer"] * 4


def sigmoid(x: float) -> float:
    return 1.0 / (1.0 + math.exp(-x))


def logit(p: float) -> float:
    p = min(max(p, 1e-6), 1 - 1e-6)
    return math.log(p / (1 - p))


def clamp(x: float, lo: float, hi: float) -> float:
    return max(lo, min(hi, x))


# ---------------------------------------------------------------------------
# Portes fiéis dos módulos da plataforma (apps/api/src/modules/srs)
# ---------------------------------------------------------------------------

SM2_INITIAL_EASE = 2.5
SM2_MIN_EASE = 1.3


def round4(x: float) -> float:
    return round(x * 10_000) / 10_000


def sm2(repetitions: int, ease: float, interval: int, q: int) -> tuple[int, float, int]:
    """Porte de sm2.ts (Woźniak, 1990)."""
    passed = q >= 3
    if passed:
        if repetitions <= 0:
            new_interval = 1
        elif repetitions == 1:
            new_interval = 6
        else:
            new_interval = math.ceil(round4(max(interval, 1) * ease))
        new_reps = repetitions + 1
    else:
        new_reps = 0
        new_interval = 1
    d = 5 - q
    delta = 0.1 - d * (0.08 + d * 0.02)
    new_ease = round4(max(SM2_MIN_EASE, ease + delta))
    return new_reps, new_ease, new_interval


def reading_time_ms(chars: int) -> float:
    return (chars / 5.5 / 200) * 60_000


def suggest_quality(tipo: str, is_correct: bool | None, score: float | None, gave_up: bool, rt_ms: float, qlen: int) -> int:
    """Porte de quality.ts (nota sugerida a partir da correção e do tempo)."""
    if gave_up:
        return 0
    if tipo == "short_answer" and score is not None:
        if score < 0.2:
            return 1
        if score < 0.5:
            return 2
        if score < 0.8:
            return 3
    elif is_correct is False:
        return 1
    base = reading_time_ms(qlen)
    allowance = 25_000 if tipo == "short_answer" else 6_000 if tipo == "true_false" else 10_000
    fluent = base + allowance
    if rt_ms <= fluent:
        return 5
    if rt_ms <= fluent * 2.5:
        return 4
    return 3


def platform_retrievability(elapsed_days: float, interval_days: int) -> float | None:
    """Porte de retention.ts: curva de potência do FSRS com S = intervalo do SM-2."""
    if interval_days <= 0:
        return None
    return (1 + (19 / 81) * max(0.0, elapsed_days) / interval_days) ** -0.5


# ---------------------------------------------------------------------------
# Memória "verdadeira" (FSRS-6)
# ---------------------------------------------------------------------------


def true_r(S: float, elapsed: float) -> float:
    return (1 + FACTOR * max(0.0, elapsed) / S) ** DECAY


def recall_update(D: float, S: float, R: float, elapsed: float, rating: Rating) -> tuple[float, float]:
    if elapsed < 1.0:
        S2 = FSRS._short_term_stability(stability=S, rating=rating)
    else:
        S2 = FSRS._next_recall_stability(difficulty=D, stability=S, retrievability=R, rating=rating)
    D2 = FSRS._next_difficulty(difficulty=D, rating=rating)
    return D2, max(S2, 0.01)


def forget_update(D: float, S: float, R: float) -> tuple[float, float]:
    S2 = FSRS._next_forget_stability(difficulty=D, stability=S, retrievability=R)
    D2 = FSRS._next_difficulty(difficulty=D, rating=Rating.Again)
    return D2, max(S2, 0.01)


def reread_update(S: float, S0: float, R: float, kappa: float) -> float:
    """Releitura (reexposição sem recuperação): ganho pequeno, maior se já houve esquecimento."""
    return S + kappa * S0 * (1 + 2 * (1 - R))


# ---------------------------------------------------------------------------
# Simulação
# ---------------------------------------------------------------------------


@dataclass
class Unidade:
    b: float  # dificuldade da unidade (escala latente)
    tipo: str
    bloom: str
    dificuldade_gerador: int  # 1–5, como estimada pelo LLM
    qlen: int  # tamanho do enunciado (caracteres)


@dataclass
class Estudante:
    idx: int
    codigo: str
    modalidade: str
    idade: int
    material: int
    theta: float
    grupo: str = ""  # experimental | control
    condicao: str = ""  # controle | individual | grupo_estudo
    grupo_estudo: str = ""
    prob_base: float = 0.0
    efeito_grupo: float = 0.0


def iso(dt: datetime) -> str:
    """Mesmo formato do Date.toISOString() usado nas exportações da plataforma."""
    return dt.astimezone(timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.%f")[:-3] + "Z"


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[1])
    ap.add_argument("--semente", type=int, default=P.semente)
    ap.add_argument("--saida", type=Path, default=Path(__file__).parent / "dados")
    ap.add_argument("--kappa", type=float, default=P.kappa_releitura)
    ap.add_argument("--tau", type=float, default=P.fator_transferencia_teste)
    args = ap.parse_args(argv)
    P.semente = args.semente
    P.kappa_releitura = args.kappa
    P.fator_transferencia_teste = args.tau
    rng = np.random.default_rng(P.semente)
    out: Path = args.saida
    out.mkdir(parents=True, exist_ok=True)

    tz_local = timezone(timedelta(hours=P.fuso_utc_offset_h))
    day0 = datetime.fromisoformat(P.dia_zero).replace(tzinfo=tz_local)

    def at(day: float) -> datetime:
        return day0 + timedelta(days=day)

    def uid() -> str:
        return str(uuid.UUID(int=int(rng.integers(0, 2**63)) << 64 | int(rng.integers(0, 2**63)), version=4))

    # --- Materiais e unidades ------------------------------------------------
    materiais: list[list[Unidade]] = []
    testes_unidades: list[list[int]] = []
    for m in range(P.n_materiais):
        unidades = []
        for _ in range(P.unidades_por_material + P.conceitos_nao_praticados_no_teste):
            tipo = str(rng.choice(TIPOS, p=TIPOS_PESOS))
            bloom = str(rng.choice(BLOOM, p=BLOOM_PESOS))
            # níveis mais altos de Bloom tendem a ser mais difíceis
            b = float(rng.normal(0, 0.8)) + 0.25 * (BLOOM.index(bloom) - 1)
            dif = int(clamp(round(3 + 1.1 * b + rng.normal(0, 0.6)), 1, 5))
            unidades.append(Unidade(b, tipo, bloom, dif, int(rng.integers(70, 240))))
        materiais.append(unidades)
        praticadas = rng.choice(P.unidades_por_material, P.itens_teste - P.conceitos_nao_praticados_no_teste, replace=False).tolist()
        extras = list(range(P.unidades_por_material, P.unidades_por_material + P.conceitos_nao_praticados_no_teste))
        ordem = [int(x) for x in praticadas] + extras
        rng.shuffle(ordem)
        testes_unidades.append(ordem)

    # --- Coorte --------------------------------------------------------------
    estudantes: list[Estudante] = []
    modalidades = ["presencial"] * (P.n_estudantes // 2) + ["ead"] * (P.n_estudantes // 2)
    rng.shuffle(modalidades)
    for i, mod in enumerate(modalidades):
        idade = 18 + rng.gamma(2.0, 2.2) if mod == "presencial" else 20 + rng.gamma(3.0, 3.3)
        estudantes.append(Estudante(i, f"P-S{i + 1:03d}", mod, int(min(idade, 60)), -1, float(rng.normal(0, 1))))
    # material: 10 presenciais + 10 EAD por material
    for mod in ("presencial", "ead"):
        grupo_mod = [e for e in estudantes if e.modalidade == mod]
        rng.shuffle(grupo_mod)
        for k, e in enumerate(grupo_mod):
            e.material = k % P.n_materiais
    # randomização estratificada (material × modalidade): metade experimental
    for m in range(P.n_materiais):
        for mod in ("presencial", "ead"):
            estrato = [e for e in estudantes if e.material == m and e.modalidade == mod]
            rng.shuffle(estrato)
            for k, e in enumerate(estrato):
                e.grupo = "experimental" if k < len(estrato) // 2 else "control"
                e.condicao = "controle" if e.grupo == "control" else ""
    # grupos de estudo: metade do experimental, estratificado por modalidade
    com_grupo: list[Estudante] = []
    for mod in ("presencial", "ead"):
        exp_mod = [e for e in estudantes if e.grupo == "experimental" and e.modalidade == mod]
        rng.shuffle(exp_mod)
        for k, e in enumerate(exp_mod):
            e.condicao = "grupo_estudo" if k < len(exp_mod) // 2 else "individual"
            if e.condicao == "grupo_estudo":
                com_grupo.append(e)
    rng.shuffle(com_grupo)
    efeitos_grupo = {}
    for k, e in enumerate(com_grupo):
        g = f"G{k // 5 + 1:02d}"
        e.grupo_estudo = g
        if g not in efeitos_grupo:
            efeitos_grupo[g] = float(rng.normal(0, P.dp_efeito_aleatorio_grupo))
        e.efeito_grupo = efeitos_grupo[g]
    a = P.prob_estudo_media * P.prob_estudo_concentracao
    bpar = (1 - P.prob_estudo_media) * P.prob_estudo_concentracao
    for e in estudantes:
        e.prob_base = float(rng.beta(a, bpar))

    # --- Estruturas de saída ------------------------------------------------
    revisoes: list[dict] = []
    testes: list[dict] = []
    testes_itens: list[dict] = []
    sus_rows: list[dict] = []
    participantes: list[dict] = []
    perfil: list[dict] = []
    diario: list[dict] = []  # dias de estudo (para as análises de engajamento)

    teste_ids = [uid() for _ in range(P.n_materiais)]
    item_ids = [[uid() for _ in range(P.itens_teste)] for _ in range(P.n_materiais)]

    for e in estudantes:
        unidades = materiais[e.material]
        K = len(unidades)
        # conhecimento prévio e leitura inicial (dia 0, após o pré-teste)
        conhece = [rng.random() < sigmoid(P.prob_conhecimento_previo_logit + 0.5 * e.theta - 0.6 * u.b) for u in unidades]
        S0_base = FSRS._initial_stability(rating=Rating.Again)
        D0_base = FSRS._initial_difficulty(rating=Rating.Good, clamp=True)
        S = []
        S0 = []
        D = []
        for j, u in enumerate(unidades):
            s = S0_base * math.exp(
                P.efeito_habilidade_estabilidade * e.theta - P.efeito_dificuldade_estabilidade * u.b + rng.normal(0, 0.25)
            )
            if conhece[j]:
                s *= P.multiplicador_conhecimento_previo
            S.append(s)
            S0.append(s)
            D.append(clamp(D0_base + 1.8 * (u.b + 0.9), 1.0, 10.0))
        hora_leitura = 19 + rng.random() * 3
        last_t = [hora_leitura / 24] * K  # leitura inicial no dia 0 à noite

        # ---------------- pré-teste (dia 0, antes da leitura) ----------------
        def aplicar_teste(fase: str, t_dia: float, recuperar) -> float:
            t_ini = at(t_dia)
            itens = testes_unidades[e.material]
            total = 0.0
            linhas = []
            for pos, j in enumerate(itens):
                tipo = TESTE_TIPOS[pos]
                p_rec = recuperar(j)
                lembrou = rng.random() < p_rec
                if tipo == "short_answer":
                    score = float(rng.beta(8, 2)) if lembrou else float(rng.beta(1.2, 8))
                    score = round(score, 2)
                    correta = score >= 0.5
                else:
                    chute = 0.25 if tipo == "multiple_choice" else 0.5
                    correta = lembrou or (rng.random() < chute)
                    score = 1.0 if correta else 0.0
                total += score
                linhas.append(
                    {
                        "participante": e.codigo,
                        "grupo": e.grupo,
                        "teste_id": teste_ids[e.material],
                        "fase": fase,
                        "item_id": item_ids[e.material][pos],
                        "posicao": pos + 1,
                        "tipo": tipo,
                        "nivel_bloom": unidades[j].bloom,
                        "correta": "true" if correta else "false",
                        "pontuacao": score,
                        "metodo_correcao": "llm" if tipo == "short_answer" else "exact",
                        "corrigido_manualmente": "false",
                    }
                )
            testes_itens.extend(linhas)
            nota = total / len(itens)
            dur = timedelta(minutes=float(rng.uniform(9, 22)))
            testes.append(
                {
                    "participante": e.codigo,
                    "grupo": e.grupo,
                    "teste_id": teste_ids[e.material],
                    "teste": f"Teste de retenção — material {e.material + 1:02d}",
                    "fase": fase,
                    "iniciado_em": iso(t_ini),
                    "enviado_em": iso(t_ini + dur),
                    "itens": len(itens),
                    "pontuacao": round(nota, 4),
                }
            )
            return nota

        pre = aplicar_teste("pre", (hora_leitura - 1) / 24, lambda j: 0.9 if conhece[j] else 0.0)

        # ---------------- período de estudo ----------------
        dias_estudo: list[int] = []
        abandonou_dia: int | None = None
        cards = []
        if e.grupo == "experimental":
            cards = [
                {
                    "id": uid(),
                    "j": j,
                    "reps": 0,
                    "ease": SM2_INITIAL_EASE,
                    "interval": 0,
                    "due_day": None,
                    "last_review": None,
                }
                for j in range(P.unidades_por_material)
            ]
            ordem_novas = list(rng.permutation(P.unidades_por_material))
            material_id = uid()
            risco = P.risco_abandono_dia_grupo if e.condicao == "grupo_estudo" else P.risco_abandono_dia
            if e.modalidade == "ead":
                risco += P.acrescimo_risco_abandono_ead
            for d in range(P.dias_estudo):
                if abandonou_dia is None and d > 0 and rng.random() < risco:
                    abandonou_dia = d
                if abandonou_dia is not None:
                    break
                semana = d // 7
                fds = at(d).weekday() >= 5
                p = e.prob_base + (P.efeito_ead_prob_estudo if e.modalidade == "ead" else 0.0)
                if e.condicao == "grupo_estudo":
                    p += P.efeito_grupo_estudo_prob + e.efeito_grupo
                p += -P.queda_semanal_prob * semana + (P.ajuste_fim_de_semana if fds else 0.0)
                if d == 0:
                    p = 0.55  # primeiro contato no mesmo dia da leitura
                if rng.random() >= clamp(p, 0.03, 0.97):
                    continue
                # horário do estudo (EAD estuda mais à noite)
                if d == 0:
                    hora = hora_leitura + 0.3 + rng.random()
                else:
                    hora = float(rng.normal(21 if e.modalidade == "ead" else 17.5, 2.2))
                hora = clamp(hora, 7.0, 23.7)
                t = d + hora / 24
                dias_estudo.append(d)
                sessao_id = uid()
                vencidas = [c for c in cards if c["due_day"] is not None and c["due_day"] <= d]
                novas = [cards[k] for k in ordem_novas if cards[k]["last_review"] is None][: P.novas_por_dia]
                fila = vencidas + novas
                rng.shuffle(fila)  # a plataforma intercala; a ordem não altera o modelo
                t_cursor = t
                for c in fila:
                    j = c["j"]
                    u = unidades[j]
                    novo = c["last_review"] is None
                    elapsed = t_cursor - last_t[j]
                    R = true_r(S[j], elapsed)
                    p_rec = sigmoid(logit(R) + P.efeito_habilidade_recordacao * e.theta)
                    lembrou = rng.random() < p_rec
                    gave_up = False
                    score = None
                    if u.tipo == "short_answer":
                        if not lembrou and rng.random() < 0.25:
                            gave_up = True
                            score = 0.0
                        else:
                            score = round(float(rng.beta(8, 2) if lembrou else rng.beta(1.5, 6)), 2)
                        is_correct = None
                    else:
                        chute = 0.25 if u.tipo == "multiple_choice" else 0.5
                        is_correct = bool(lembrou or rng.random() < chute)
                    # tempo de resposta (ms)
                    base_s = {"multiple_choice": 6.0, "true_false": 3.5, "short_answer": 15.0}[u.tipo]
                    if lembrou:
                        med = base_s * (1.5 - 0.7 * R)
                    else:
                        med = base_s * 2.0
                    rt = reading_time_ms(u.qlen) + float(rng.lognormal(math.log(med * 1000), 0.45))
                    q_sug = suggest_quality(u.tipo, is_correct, score, gave_up, rt, u.qlen)
                    q = q_sug
                    if rng.random() > P.prob_confirma_nota:
                        q = int(clamp(q + (-1 if rng.random() < 0.8 else 1), 0, 5))
                    # memória verdadeira
                    if lembrou:
                        rating = Rating.Easy if R > 0.95 and rng.random() < 0.2 else Rating.Hard if R < 0.5 else Rating.Good
                        D[j], S[j] = recall_update(D[j], S[j], R, elapsed, rating)
                    else:
                        D[j], S[j] = forget_update(D[j], S[j], R)
                    last_t[j] = t_cursor
                    # plataforma: estimativa de retenção e SM-2
                    pred = None
                    if not novo:
                        pred = platform_retrievability(t_cursor - c["last_review"], c["interval"])
                    due_before = c["due_day"]
                    reps0, ease0, int0 = c["reps"], c["ease"], c["interval"]
                    reps1, ease1, int1 = sm2(reps0, ease0, int0, q)
                    c.update(reps=reps1, ease=ease1, interval=int1, due_day=d + int1, last_review=t_cursor)
                    answered = at(t_cursor)
                    rated = answered + timedelta(seconds=float(rng.uniform(2, 8)))
                    revisoes.append(
                        {
                            "participante": e.codigo,
                            "grupo": e.grupo,
                            "revisao_id": uid(),
                            "cartao_id": c["id"],
                            "sessao_id": sessao_id,
                            "material_id": material_id,
                            "respondido_em": iso(answered),
                            "avaliado_em": iso(rated),
                            "tipo_questao": u.tipo,
                            "nivel_bloom": u.bloom,
                            "dificuldade": u.dificuldade_gerador,
                            "cartao_novo": "true" if novo else "false",
                            "repeticao_mesmo_dia": "false",
                            "pratica_livre": "false",
                            "desistiu": "true" if gave_up else "false",
                            "correta_auto": "" if is_correct is None else ("true" if is_correct else "false"),
                            "metodo_correcao": "llm" if u.tipo == "short_answer" else "exact",
                            "pontuacao_correcao": "" if score is None else score,
                            "tempo_resposta_ms": int(rt),
                            "nota_sugerida": q_sug,
                            "nota": q,
                            "repeticoes_antes": reps0,
                            "ef_antes": ease0,
                            "intervalo_antes": int0,
                            "repeticoes_depois": reps1,
                            "ef_depois": ease1,
                            "intervalo_depois": int1,
                            "vencimento_anterior": "" if due_before is None else iso(at(due_before + 4 / 24)),
                            "proximo_vencimento": iso(at(d + int1 + 4 / 24)),
                            "dias_atraso": "" if due_before is None else max(0, d - due_before),
                            "recordacao_prevista": "" if pred is None else round(pred, 4),
                        }
                    )
                    t_cursor += (rt + 4000) / 86_400_000
                    # re-drill (passo 7 do SM-2): repete no mesmo dia até nota ≥ 4
                    tentativas = 0
                    while q < 4 and tentativas < 2:
                        tentativas += 1
                        t_cursor += float(rng.uniform(1, 4)) / 1440
                        acertou = rng.random() < 0.85
                        if acertou:
                            D[j], S[j] = recall_update(D[j], S[j], true_r(S[j], t_cursor - last_t[j]), t_cursor - last_t[j], Rating.Good)
                        last_t[j] = t_cursor
                        q_rd = int(rng.choice([4, 5], p=[0.6, 0.4])) if acertou else int(rng.choice([1, 2, 3], p=[0.4, 0.3, 0.3]))
                        revisoes.append(
                            {
                                **revisoes[-1],
                                "revisao_id": uid(),
                                "respondido_em": iso(at(t_cursor)),
                                "avaliado_em": iso(at(t_cursor) + timedelta(seconds=3)),
                                "cartao_novo": "false",
                                "repeticao_mesmo_dia": "true",
                                "desistiu": "false",
                                "correta_auto": "" if u.tipo == "short_answer" else ("true" if acertou else "false"),
                                "pontuacao_correcao": "" if u.tipo != "short_answer" else round(0.85 if acertou else 0.3, 2),
                                "tempo_resposta_ms": int(rt * 0.6),
                                "nota_sugerida": q_rd,
                                "nota": q_rd,
                                "repeticoes_antes": "",
                                "ef_antes": "",
                                "intervalo_antes": "",
                                "repeticoes_depois": "",
                                "ef_depois": "",
                                "intervalo_depois": "",
                                "vencimento_anterior": "",
                                "proximo_vencimento": "",
                                "dias_atraso": "",
                                "recordacao_prevista": "",
                            }
                        )
                        q = q_rd
                diario.append({"participante": e.codigo, "dia": d, "revisoes": len(fila)})
        else:
            # controle: releitura do material (métodos habituais)
            for d in range(1, P.dias_estudo):
                pr = P.releitura_dias_1_13 if d <= 13 else P.releitura_dias_14_17 if d <= 17 else P.releitura_dias_18_20
                pr *= 0.6 + 0.8 * e.prob_base  # diligência individual
                if rng.random() >= pr:
                    continue
                t = d + clamp(float(rng.normal(20, 2)), 8, 23.5) / 24
                dias_estudo.append(d)
                for j in range(K):
                    R = true_r(S[j], t - last_t[j])
                    S[j] = reread_update(S[j], S0[j], R, P.kappa_releitura)
                    last_t[j] = t

        # ---------------- pós-teste (dia 28) ----------------
        fez_pos = rng.random() < P.prob_faz_pos_teste
        pos = None
        t_pos = P.dia_pos_teste + float(rng.uniform(9, 21)) / 24
        if fez_pos:

            def rec_pos(j: int) -> float:
                R = true_r(S[j], t_pos - last_t[j])
                return sigmoid(logit(R * P.fator_transferencia_teste) + P.efeito_habilidade_recordacao * e.theta)

            pos = aplicar_teste("post", t_pos, rec_pos)

        # ---------------- SUS (dia 21; só quem usou a plataforma) ----------------
        sus_score = None
        if e.grupo == "experimental" and dias_estudo:
            p_resp = P.prob_responde_sus if abandonou_dia is None else P.prob_responde_sus_quem_abandonou
            if rng.random() < p_resp:
                engaj = (len(dias_estudo) - 11) / 5
                u_sat = float(rng.normal(0, 1)) + 0.25 * engaj
                resp = []
                for k in range(10):
                    positivo = k % 2 == 0
                    off = [0.1, -0.2, 0.0, -0.6, 0.0, 0.0, 0.1, -0.1, 0.05, -0.1][k]
                    if positivo:
                        x = P.sus_media_itens_positivos + off + P.sus_carga_satisfacao * u_sat + rng.normal(0, P.sus_ruido)
                    else:
                        x = P.sus_media_itens_negativos + off - P.sus_carga_satisfacao * u_sat + rng.normal(0, P.sus_ruido)
                    resp.append(int(clamp(round(x), 1, 5)))
                sus_score = 2.5 * sum((r - 1) if k % 2 == 0 else (5 - r) for k, r in enumerate(resp))
                row = {"participante": e.codigo, "grupo": e.grupo, "respondido_em": iso(at(P.dia_sus + 0.85))}
                row.update({f"q{k + 1}": r for k, r in enumerate(resp)})
                row.update({"pontuacao_sus": sus_score, "comentario": ""})
                sus_rows.append(row)

        # ---------------- resumo por participante ----------------
        minhas = [r for r in revisoes if r["participante"] == e.codigo] if e.grupo == "experimental" else []
        primeiras = [r for r in minhas if r["repeticao_mesmo_dia"] == "false"]
        agendadas = [r for r in primeiras if r["dias_atraso"] != ""]
        ultimo = max([r["respondido_em"] for r in minhas], default=iso(at(t_pos if fez_pos else 0.9)))
        participantes.append(
            {
                "participante": e.codigo,
                "papel": "student",
                "grupo": e.grupo,
                "modalidade": e.modalidade,  # campo informado no cadastro da plataforma
                "cadastrado_em": iso(at(-float(rng.uniform(1, 4)))),
                "consentimento_em": iso(at(-float(rng.uniform(0.2, 0.9)))),
                "ultimo_acesso": ultimo,
                "materiais": 1 if e.grupo == "experimental" else 0,
                "cartoes": len(cards),
                "revisoes": len(primeiras),
                "taxa_acerto": round(sum(r["nota"] >= 3 for r in primeiras) / len(primeiras), 4) if primeiras else "",
                "pontualidade": round(sum(r["dias_atraso"] == 0 for r in agendadas) / len(agendadas), 4) if agendadas else "",
                "dias_com_estudo": len(dias_estudo) if e.grupo == "experimental" else 0,
                "sus": "" if sus_score is None else sus_score,
                "teste_pre": round(pre, 4),
                "teste_pos": "" if pos is None else round(pos, 4),
                "grupos_estudo": 1 if e.grupo_estudo else 0,
            }
        )
        perfil.append(
            {
                "participante": e.codigo,
                "modalidade": e.modalidade,
                "idade": e.idade,
                "material": f"M{e.material + 1:02d}",
                "grupo": e.grupo,
                "condicao": e.condicao,
                "grupo_estudo": e.grupo_estudo,
                "habilidade_latente": round(e.theta, 3),
                "dias_estudo_ou_releitura": len(dias_estudo),
                "abandonou_no_dia": "" if abandonou_dia is None else abandonou_dia,
                "dias_estudados_lista": " ".join(map(str, dias_estudo)),
            }
        )

    # ---------------- avaliação das perguntas por especialistas ----------------
    avaliacoes = []
    crit_media = {"relevancia": 4.35, "fidelidade": 4.45, "clareza": 4.15, "adequacao_dificuldade": 3.85}
    concord_bloom = {"remember": 0.92, "understand": 0.85, "apply": 0.76, "analyze": 0.70, "evaluate": 0.62, "create": 0.55}
    vies_av = [float(rng.normal(0, 0.18)) for _ in range(P.n_avaliadores)]
    for m, unidades in enumerate(materiais):
        amostra = rng.choice(len(unidades), P.perguntas_avaliadas_por_material, replace=False)
        for j in amostra:
            u = unidades[int(j)]
            qual = float(rng.normal(0, 1))
            fid_auto = 1.0 if rng.random() < 0.82 else round(float(rng.uniform(0.62, 0.99)), 3)
            cartao = uid()
            for a_ in range(P.n_avaliadores):
                notas = {}
                for crit, mu in crit_media.items():
                    extra = 0.6 * (fid_auto - 0.95) * 4 if crit == "fidelidade" else 0.0
                    extra += -0.25 * max(0, u.dificuldade_gerador - 3) if crit == "adequacao_dificuldade" else 0.0
                    x = mu + 0.55 * qual + vies_av[a_] + extra + rng.normal(0, 0.5)
                    notas[crit] = int(clamp(round(x), 1, 5))
                concorda = rng.random() < concord_bloom[u.bloom] + 0.05 * qual
                sug = ""
                if not concorda:
                    k = BLOOM.index(u.bloom)
                    viz = [BLOOM[i] for i in (k - 1, k + 1) if 0 <= i < len(BLOOM)]
                    sug = str(rng.choice(viz))
                avaliacoes.append(
                    {
                        "avaliador": f"AV-{a_ + 1:02d}",
                        "cartao_id": cartao,
                        "tipo": u.tipo,
                        "nivel_bloom": u.bloom,
                        "dificuldade": u.dificuldade_gerador,
                        "fidelidade_automatica": fid_auto,
                        **notas,
                        "concorda_bloom": "true" if concorda else "false",
                        "bloom_sugerido": sug,
                        "comentario": "",
                        "avaliado_em": iso(at(30 + a_ + float(rng.uniform(0.3, 0.9)))),
                    }
                )

    # ---------------- gravação ----------------
    def gravar(nome: str, linhas: list[dict]) -> None:
        if not linhas:
            return
        with open(out / f"{nome}.csv", "w", newline="", encoding="utf-8-sig") as f:
            w = csv.DictWriter(f, fieldnames=list(linhas[0].keys()))
            w.writeheader()
            w.writerows(linhas)

    gravar("participantes", participantes)
    gravar("revisoes", revisoes)
    gravar("testes", testes)
    gravar("testes_itens", testes_itens)
    gravar("sus", sus_rows)
    gravar("avaliacoes", avaliacoes)
    gravar("perfil_simulado", perfil)
    gravar("diario_simulado", diario)
    with open(out / "parametros.json", "w", encoding="utf-8") as f:
        json.dump(asdict(P) | {"fsrs_parametros": list(FSRS.parameters)}, f, ensure_ascii=False, indent=2)

    # resumo rápido para calibração
    import statistics as st

    def med(xs):
        xs = [x for x in xs if x not in ("", None)]
        return (round(st.mean(xs), 4), round(st.stdev(xs), 4), len(xs)) if len(xs) > 1 else None

    for g in ("experimental", "control"):
        ps = [p for p in participantes if p["grupo"] == g]
        print(g, "pre", med([p["teste_pre"] for p in ps]), "pos", med([p["teste_pos"] for p in ps]))
    exp_ = [p for p in participantes if p["grupo"] == "experimental"]
    pos_e = [p["teste_pos"] for p in exp_ if p["teste_pos"] != ""]
    pos_c = [p["teste_pos"] for p in participantes if p["grupo"] == "control" and p["teste_pos"] != ""]
    sd = math.sqrt((st.variance(pos_e) + st.variance(pos_c)) / 2)
    print("d(pos) =", round((st.mean(pos_e) - st.mean(pos_c)) / sd, 3))
    print("SUS", med([r["pontuacao_sus"] for r in sus_rows]))
    print("revisoes", len(revisoes), "dias_estudo exp", med([p["dias_com_estudo"] for p in exp_]))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
