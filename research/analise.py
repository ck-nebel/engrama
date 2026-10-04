#!/usr/bin/env python3
"""
Análise estatística da validação da plataforma Engrama.

Lê os arquivos CSV exportados no "Painel da pesquisa" e gera um relatório em
Markdown (com tabelas prontas para o capítulo de resultados) e gráficos PNG.

Uso:
    python analise.py --dados ./exportacao --saida ./resultado

Testes aplicados (conforme a seção 6.3 do projeto):
  * Pré × pós dentro de cada grupo: teste t pareado (se as diferenças forem
    normais pelo Shapiro-Wilk) ou Wilcoxon (caso contrário).
  * Experimental × controle: teste t independente de Welch (se normal) ou
    Mann-Whitney (caso contrário), no pós-teste (variável principal) e no ganho.
  * Complementar: ANCOVA (pós-teste ~ grupo + pré-teste).
  * Tamanhos de efeito: d de Cohen / g de Hedges ou correlação rank-bisserial.

Com 5 a 10 participantes o poder estatístico é baixo: relate o estudo como
piloto/exploratório e dê destaque aos tamanhos de efeito e seus intervalos.
"""
from __future__ import annotations

import argparse
import math
import sys
from dataclasses import dataclass
from pathlib import Path

import numpy as np
import pandas as pd
from scipy import stats

ALPHA = 0.05
GROUP_LABELS = {"experimental": "Experimental", "control": "Controle"}

# Paleta documentada (a mesma dos gráficos da plataforma).
COLOR_1 = "#2a78d6"
COLOR_2 = "#eb6834"
GRID = "#e6e6ef"
INK = "#16162a"
MUTED = "#6b6b85"


# ---------------------------------------------------------------------------
# Leitura
# ---------------------------------------------------------------------------


def find_csv(folder: Path, dataset: str) -> Path | None:
    """Aceita tanto 'revisoes.csv' quanto 'engrama-revisoes-AAAA-MM-DD.csv' (o mais recente)."""
    exact = folder / f"{dataset}.csv"
    if exact.exists():
        return exact
    matches = sorted(folder.glob(f"engrama-{dataset}-*.csv"))
    # 'testes' não pode casar com 'testes_itens'
    matches = [m for m in matches if m.name[len(f"engrama-{dataset}-") :][:1].isdigit()]
    return matches[-1] if matches else None


def read_dataset(folder: Path, dataset: str) -> pd.DataFrame | None:
    path = find_csv(folder, dataset)
    if path is None:
        return None
    try:
        return pd.read_csv(path, encoding="utf-8-sig")
    except pd.errors.EmptyDataError:
        return None


def as_bool(series: pd.Series) -> pd.Series:
    return series.astype(str).str.lower().isin(["true", "1", "t", "sim"])


def restrict_to_groups(df: pd.DataFrame, groups: tuple[str, ...], lines: list[str], what: str) -> pd.DataFrame:
    """Mantém só os participantes dos grupos do estudo (exclui contas de piloto, testes do pesquisador etc.).

    Se ninguém pertence a esses grupos (por exemplo, antes da formação dos grupos), usa todos os registros.
    """
    if "grupo" not in df.columns:
        return df
    grupo = df["grupo"].fillna("").astype(str)
    keep = grupo.isin(groups)
    if not keep.any():
        lines.append(f"_Nenhum participante nos grupos {', '.join(GROUP_LABELS.get(g, g) for g in groups)}: {what} de todos os registros._\n")
        return df
    excluded = df.loc[~keep, "participante"].nunique() if "participante" in df.columns else int((~keep).sum())
    if excluded:
        lines.append(f"_{excluded} participante(s) fora do(s) grupo(s) {', '.join(GROUP_LABELS.get(g, g) for g in groups)} não entra(m) nesta seção._\n")
    return df[keep].copy()


# ---------------------------------------------------------------------------
# Estatística
# ---------------------------------------------------------------------------


@dataclass
class TestResult:
    name: str
    statistic: float | None
    p_value: float | None
    effect_name: str
    effect: float | None
    n: str
    note: str = ""


def shapiro_normal(x: np.ndarray) -> tuple[bool | None, float | None]:
    """Shapiro-Wilk; exige n ≥ 3. Retorna (é_normal, p)."""
    x = x[~np.isnan(x)]
    if len(x) < 3 or np.allclose(x, x[0]):
        return None, None
    p = float(stats.shapiro(x).pvalue)
    return p > ALPHA, p


def paired_test(pre: np.ndarray, post: np.ndarray) -> TestResult:
    mask = ~(np.isnan(pre) | np.isnan(post))
    pre, post = pre[mask], post[mask]
    n = len(pre)
    if n < 2:
        return TestResult("—", None, None, "—", None, str(n), "amostra insuficiente (n < 2 pares)")
    d = post - pre
    normal, p_norm = shapiro_normal(d)
    if np.allclose(d, 0):
        return TestResult("—", None, None, "—", 0.0, str(n), "todas as diferenças são zero")
    if normal:
        t = stats.ttest_rel(post, pre)
        sd = float(np.std(d, ddof=1))
        dz = float(np.mean(d) / sd) if sd > 0 else None
        return TestResult(
            "t pareado", float(t.statistic), float(t.pvalue), "d_z de Cohen", dz, str(n), f"Shapiro-Wilk das diferenças: p = {p_norm:.3f}"
        )
    w = stats.wilcoxon(post, pre)
    nonzero = d[d != 0]
    ranks = stats.rankdata(np.abs(nonzero))
    t_plus = float(ranks[nonzero > 0].sum())
    t_minus = float(ranks[nonzero < 0].sum())
    r_rb = (t_plus - t_minus) / (t_plus + t_minus) if (t_plus + t_minus) > 0 else None
    note = f"Shapiro-Wilk das diferenças: p = {p_norm:.3f}" if p_norm is not None else "normalidade não testável (n < 3)"
    return TestResult("Wilcoxon (postos sinalizados)", float(w.statistic), float(w.pvalue), "r rank-bisserial", r_rb, str(n), note)


def independent_test(a: np.ndarray, b: np.ndarray) -> TestResult:
    a = a[~np.isnan(a)]
    b = b[~np.isnan(b)]
    n = f"{len(a)} × {len(b)}"
    if len(a) < 2 or len(b) < 2:
        return TestResult("—", None, None, "—", None, n, "amostra insuficiente (menos de 2 por grupo)")
    na, pa = shapiro_normal(a)
    nb, pb = shapiro_normal(b)
    if na and nb:
        t = stats.ttest_ind(a, b, equal_var=False)
        pooled = math.sqrt(((len(a) - 1) * np.var(a, ddof=1) + (len(b) - 1) * np.var(b, ddof=1)) / (len(a) + len(b) - 2))
        d = (np.mean(a) - np.mean(b)) / pooled if pooled > 0 else None
        g = d * (1 - 3 / (4 * (len(a) + len(b)) - 9)) if d is not None else None
        lev = stats.levene(a, b).pvalue
        return TestResult(
            "t de Welch", float(t.statistic), float(t.pvalue), "g de Hedges", g, n, f"Shapiro: p = {pa:.3f} e {pb:.3f}; Levene: p = {lev:.3f}"
        )
    u = stats.mannwhitneyu(a, b, alternative="two-sided")
    r_rb = 2 * float(u.statistic) / (len(a) * len(b)) - 1
    note = "normalidade rejeitada ou não testável"
    return TestResult("Mann-Whitney U", float(u.statistic), float(u.pvalue), "r rank-bisserial", r_rb, n, note)


def ancova(df: pd.DataFrame) -> dict | None:
    """Pós-teste ~ grupo (experimental = 1) + pré-teste, por mínimos quadrados."""
    d = df.dropna(subset=["pre", "post"])
    d = d[d["grupo"].isin(["experimental", "control"])]
    if d["grupo"].nunique() < 2 or len(d) < 5:
        return None
    y = d["post"].to_numpy(float)
    X = np.column_stack([np.ones(len(d)), (d["grupo"] == "experimental").astype(float), d["pre"].to_numpy(float)])
    beta, *_ = np.linalg.lstsq(X, y, rcond=None)
    resid = y - X @ beta
    dof = len(y) - X.shape[1]
    if dof <= 0:
        return None
    sigma2 = float(resid @ resid) / dof
    cov = sigma2 * np.linalg.pinv(X.T @ X)
    se = float(math.sqrt(cov[1, 1]))
    t = float(beta[1] / se) if se > 0 else float("nan")
    p = float(2 * stats.t.sf(abs(t), dof))
    ci = stats.t.ppf(0.975, dof) * se
    return {"coef": float(beta[1]), "se": se, "t": t, "p": p, "dof": dof, "ci": (float(beta[1] - ci), float(beta[1] + ci))}


def quadratic_weighted_kappa(a: np.ndarray, b: np.ndarray, categories=(1, 2, 3, 4, 5)) -> float | None:
    """Kappa de Cohen com pesos quadráticos (notas ordinais de 1 a 5)."""
    if len(a) < 2:
        return None
    k = len(categories)
    idx = {c: i for i, c in enumerate(categories)}
    O = np.zeros((k, k))
    for x, y in zip(a, b):
        O[idx[int(x)], idx[int(y)]] += 1
    W = np.array([[(i - j) ** 2 / (k - 1) ** 2 for j in range(k)] for i in range(k)])
    E = np.outer(O.sum(axis=1), O.sum(axis=0)) / O.sum()
    denom = (W * E).sum()
    return None if denom == 0 else float(1 - (W * O).sum() / denom)


# ---------------------------------------------------------------------------
# Formatação
# ---------------------------------------------------------------------------


def f(x, digits=2, pct=False) -> str:
    if x is None or (isinstance(x, float) and (math.isnan(x) or math.isinf(x))):
        return "—"
    if pct:
        return f"{x * 100:.1f}%".replace(".", ",")
    return f"{x:.{digits}f}".replace(".", ",")


def fp(p: float | None) -> str:
    if p is None:
        return "—"
    return "< 0,001" if p < 0.001 else f(p, 3)


def md_table(headers: list[str], rows: list[list[str]]) -> str:
    out = ["| " + " | ".join(headers) + " |", "|" + "|".join(["---"] * len(headers)) + "|"]
    out += ["| " + " | ".join(str(c) for c in r) + " |" for r in rows]
    return "\n".join(out)


def describe(x: pd.Series, pct=True) -> list[str]:
    x = x.dropna()
    if len(x) == 0:
        return ["0", "—", "—", "—"]
    q1, q3 = x.quantile(0.25), x.quantile(0.75)
    sd = x.std(ddof=1) if len(x) > 1 else float("nan")
    return [
        str(len(x)),
        f"{f(x.mean(), pct=pct)} ± {f(sd, pct=pct)}",
        f"{f(x.median(), pct=pct)} [{f(q1, pct=pct)}–{f(q3, pct=pct)}]",
        f"{f(x.min(), pct=pct)}–{f(x.max(), pct=pct)}",
    ]


def interpret_effect(name: str, value: float | None) -> str:
    if value is None:
        return ""
    v = abs(value)
    if "rank" in name:
        return "desprezível" if v < 0.1 else "pequeno" if v < 0.3 else "médio" if v < 0.5 else "grande"
    return "desprezível" if v < 0.2 else "pequeno" if v < 0.5 else "médio" if v < 0.8 else "grande"


def sus_adjective(score: float) -> str:
    """Faixas pelas médias SUS dos adjetivos de Bangor, Kortum e Miller (2009)."""
    if score >= 85.5:
        return "Excelente"
    if score >= 71.4:
        return "Bom"
    if score >= 50.9:
        return "Razoável (OK)"
    if score >= 35.7:
        return "Ruim"
    return "Péssimo"


# ---------------------------------------------------------------------------
# Gráficos
# ---------------------------------------------------------------------------


def setup_matplotlib():
    import matplotlib

    matplotlib.use("Agg")
    import matplotlib.pyplot as plt

    plt.rcParams.update(
        {
            "font.family": "sans-serif",
            "font.size": 10,
            "axes.edgecolor": "#c9c9d6",
            "axes.labelcolor": MUTED,
            "xtick.color": MUTED,
            "ytick.color": MUTED,
            "axes.grid": True,
            "grid.color": GRID,
            "grid.linewidth": 0.8,
            "axes.spines.top": False,
            "axes.spines.right": False,
            "axes.titleweight": "bold",
            "axes.titlesize": 11,
            "legend.frameon": False,
        }
    )
    return plt


def plot_pre_post(df: pd.DataFrame, path: Path):
    plt = setup_matplotlib()
    fig, ax = plt.subplots(figsize=(6.4, 4.2))
    colors = {"experimental": COLOR_1, "control": COLOR_2}
    for grupo, sub in df.dropna(subset=["pre", "post"]).groupby("grupo"):
        if grupo not in colors:
            continue
        for _, row in sub.iterrows():
            ax.plot([0, 1], [row["pre"] * 100, row["post"] * 100], color=colors[grupo], alpha=0.35, linewidth=1.2)
        ax.plot(
            [0, 1],
            [sub["pre"].mean() * 100, sub["post"].mean() * 100],
            color=colors[grupo],
            linewidth=2.5,
            marker="o",
            markersize=7,
            markeredgecolor="white",
            markeredgewidth=2,
            label=f"{GROUP_LABELS[grupo]} (média, n = {len(sub)})",
        )
    ax.set_xticks([0, 1], ["Pré-teste", "Pós-teste"])
    ax.set_xlim(-0.2, 1.2)
    ax.set_ylim(0, 100)
    ax.set_ylabel("Acertos (%)")
    ax.set_title("Retenção antes e depois — linhas finas: participantes")
    ax.legend(loc="lower right")
    ax.grid(axis="x", visible=False)
    fig.tight_layout()
    fig.savefig(path, dpi=160)
    plt.close(fig)


def plot_intervals(weekly: pd.DataFrame, path: Path):
    plt = setup_matplotlib()
    fig, ax = plt.subplots(figsize=(6.4, 3.6))
    ax.plot(weekly["semana"], weekly["media"], color=COLOR_1, linewidth=2, marker="o", markersize=6, markeredgecolor="white", markeredgewidth=2, label="Média")
    ax.plot(weekly["semana"], weekly["mediana"], color=COLOR_2, linewidth=2, marker="o", markersize=6, markeredgecolor="white", markeredgewidth=2, label="Mediana")
    ax.set_ylabel("Intervalo agendado (dias)")
    ax.set_title("Evolução dos intervalos de revisão por semana")
    ax.legend()
    ax.grid(axis="x", visible=False)
    fig.autofmt_xdate()
    fig.tight_layout()
    fig.savefig(path, dpi=160)
    plt.close(fig)


def plot_calibration(cal: pd.DataFrame, path: Path):
    plt = setup_matplotlib()
    fig, ax = plt.subplots(figsize=(4.8, 4.4))
    ax.plot([0, 100], [0, 100], color="#c9c9d6", linewidth=1)
    sizes = 30 + 170 * cal["n"] / cal["n"].max()
    ax.scatter(cal["prevista"] * 100, cal["observada"] * 100, s=sizes, color=COLOR_1, edgecolor="white", linewidth=2, zorder=3)
    ax.set_xlim(0, 100)
    ax.set_ylim(0, 100)
    ax.set_xlabel("Recordação prevista (%)")
    ax.set_ylabel("Recordação observada (%)")
    ax.set_title("Calibração da retenção estimada")
    fig.tight_layout()
    fig.savefig(path, dpi=160)
    plt.close(fig)


# ---------------------------------------------------------------------------
# Seções do relatório
# ---------------------------------------------------------------------------


def section_retention(folder: Path, out: Path, figs: Path, lines: list[str]):
    tests = read_dataset(folder, "testes")
    lines.append("## 1. Retenção de conteúdo (pré-teste × pós-teste)\n")
    if tests is None or tests.empty:
        lines.append("_Arquivo `testes.csv` ausente ou vazio: nenhum teste de retenção foi respondido._\n")
        return
    t = tests[tests["enviado_em"].notna() & (tests["enviado_em"].astype(str) != "")].copy()
    t["pontuacao"] = pd.to_numeric(t["pontuacao"], errors="coerce")
    wide = t.pivot_table(index=["participante", "grupo"], columns="fase", values="pontuacao", aggfunc="mean").reset_index()
    for col in ("pre", "post"):
        if col not in wide.columns:
            wide[col] = np.nan
    wide["grupo"] = wide["grupo"].fillna("")
    wide["ganho"] = wide["post"] - wide["pre"]
    wide.to_csv(out / "retencao_por_participante.csv", index=False, encoding="utf-8-sig")

    lines.append("Pontuação = proporção de acertos no teste (0–100%), com crédito parcial nas questões abertas.\n")
    rows = []
    for g in ("experimental", "control"):
        sub = wide[wide["grupo"] == g]
        for var, label in (("pre", "Pré-teste"), ("post", "Pós-teste"), ("ganho", "Ganho (pós − pré)")):
            rows.append([GROUP_LABELS[g], label, *describe(sub[var])])
    lines.append(md_table(["Grupo", "Medida", "n", "Média ± DP", "Mediana [IQR]", "Mín–máx"], rows) + "\n")

    lines.append("### 1.1 Comparação dentro de cada grupo (pré × pós)\n")
    rows = []
    for g in ("experimental", "control"):
        sub = wide[wide["grupo"] == g]
        r = paired_test(sub["pre"].to_numpy(float), sub["post"].to_numpy(float))
        rows.append([GROUP_LABELS[g], r.name, r.n, f(r.statistic, 3), fp(r.p_value), f"{r.effect_name}: {f(r.effect)} ({interpret_effect(r.effect_name, r.effect)})" if r.effect is not None else "—", r.note])
    lines.append(md_table(["Grupo", "Teste", "n", "Estatística", "p", "Tamanho de efeito", "Observação"], rows) + "\n")

    lines.append("### 1.2 Comparação entre grupos (experimental × controle)\n")
    exp = wide[wide["grupo"] == "experimental"]
    ctl = wide[wide["grupo"] == "control"]
    rows = []
    for var, label in (("post", "Pós-teste (variável principal)"), ("ganho", "Ganho (pós − pré)")):
        r = independent_test(exp[var].to_numpy(float), ctl[var].to_numpy(float))
        rows.append([label, r.name, r.n, f(r.statistic, 3), fp(r.p_value), f"{r.effect_name}: {f(r.effect)} ({interpret_effect(r.effect_name, r.effect)})" if r.effect is not None else "—", r.note])
    lines.append(md_table(["Variável", "Teste", "n", "Estatística", "p", "Tamanho de efeito", "Observação"], rows) + "\n")
    lines.append(
        "Hipótese nula (H0): não há diferença na retenção entre o grupo que usou a plataforma e o grupo de controle. "
        f"Rejeita-se H0 se p < {f(ALPHA)} no pós-teste.\n"
    )

    a = ancova(wide)
    if a:
        lines.append("### 1.3 Análise complementar: ANCOVA (pós-teste ~ grupo + pré-teste)\n")
        lines.append(
            f"Efeito do grupo experimental, controlando o pré-teste: {f(a['coef'] * 100, 1)} pontos percentuais "
            f"(IC 95%: {f(a['ci'][0] * 100, 1)} a {f(a['ci'][1] * 100, 1)}; t({a['dof']}) = {f(a['t'], 3)}; p = {fp(a['p'])}).\n"
        )

    if not wide.dropna(subset=["pre", "post"]).empty:
        plot_pre_post(wide, figs / "retencao_pre_pos.png")
        lines.append("![Retenção pré e pós](graficos/retencao_pre_pos.png)\n")


def section_sus(folder: Path, lines: list[str]):
    sus = read_dataset(folder, "sus")
    lines.append("## 2. Usabilidade (SUS)\n")
    if sus is None or sus.empty:
        lines.append("_Nenhuma resposta ao SUS._\n")
        return
    sus = restrict_to_groups(sus, ("experimental", "control"), lines, "usando as respostas")
    sus["pontuacao_sus"] = pd.to_numeric(sus["pontuacao_sus"], errors="coerce")
    last = sus.sort_values("respondido_em").groupby("participante").tail(1)
    rows = []
    for g, sub in [("Todos", last), *[(GROUP_LABELS.get(k, k or "Sem grupo"), v) for k, v in last.groupby(last["grupo"].fillna(""))]]:
        x = sub["pontuacao_sus"].dropna()
        if len(x) == 0:
            continue
        sd = x.std(ddof=1) if len(x) > 1 else float("nan")
        rows.append([g, str(len(x)), f(x.mean(), 1), f(sd, 1), f(x.median(), 1), sus_adjective(float(x.mean()))])
    lines.append(md_table(["Grupo", "n", "Média", "DP", "Mediana", "Classificação (Bangor et al., 2009)"], rows) + "\n")
    items = [c for c in sus.columns if c.startswith("q") and c[1:].isdigit()]
    if items:
        means = [f(pd.to_numeric(last[c], errors="coerce").mean(), 2) for c in items]
        lines.append("Média por item (1 = discordo totalmente, 5 = concordo totalmente; itens pares são negativos):\n")
        lines.append(md_table([c.upper() for c in items], [means]) + "\n")
    lines.append("Referência: a média de 500 estudos é ≈ 68 (Sauro, 2011); acima de 68 indica usabilidade acima da média.\n")


def section_logs(folder: Path, figs: Path, lines: list[str]):
    rev = read_dataset(folder, "revisoes")
    lines.append("## 3. Registros de uso (logs automáticos)\n")
    if rev is None or rev.empty:
        lines.append("_Nenhuma revisão registrada._\n")
        return
    # Durante o estudo só o grupo experimental usa as sessões de estudo.
    rev = restrict_to_groups(rev, ("experimental",), lines, "usando as revisões")
    rev["nota"] = pd.to_numeric(rev["nota"], errors="coerce")
    first = rev[rev["nota"].notna() & ~as_bool(rev["repeticao_mesmo_dia"]) & ~as_bool(rev["pratica_livre"])].copy()
    first["lembrou"] = first["nota"] >= 3
    if first.empty:
        lines.append("_Nenhuma revisão avaliada._\n")
        return

    per_part = first.groupby(["participante", "grupo"], dropna=False).agg(revisoes=("lembrou", "size"), acerto=("lembrou", "mean")).reset_index()
    lines.append(f"Total de respostas (primeira tentativa, com nota): **{len(first)}**, de {first['participante'].nunique()} participante(s).\n")
    lines.append("### 3.1 Taxa de acertos por participante\n")
    lines.append(md_table(["Participante", "Grupo", "Revisões", "Acerto (nota ≥ 3)"], [[r.participante, GROUP_LABELS.get(str(r.grupo), "—"), str(r.revisoes), f(r.acerto, pct=True)] for r in per_part.itertuples()]) + "\n")

    def breakdown(col: str, title: str):
        g = first.groupby(col).agg(respostas=("lembrou", "size"), acerto=("lembrou", "mean"), nota_media=("nota", "mean")).reset_index()
        lines.append(f"### {title}\n")
        lines.append(md_table([col.replace("_", " ").capitalize(), "Respostas", "Acerto", "Nota média"], [[str(getattr(r, col)), str(r.respostas), f(r.acerto, pct=True), f(r.nota_media)] for r in g.itertuples()]) + "\n")

    breakdown("nivel_bloom", "3.2 Distribuição por nível da Taxonomia de Bloom")
    breakdown("dificuldade", "3.3 Distribuição por nível de dificuldade")
    breakdown("tipo_questao", "3.4 Distribuição por tipo de pergunta")

    lines.append("### 3.5 Aderência ao calendário de revisões\n")
    late = pd.to_numeric(first["dias_atraso"], errors="coerce").dropna()
    if len(late):
        lines.append(
            f"Revisões agendadas feitas no dia previsto: **{f((late == 0).mean(), pct=True)}** (n = {len(late)}); "
            f"atraso médio: {f(late.mean(), 2)} dia(s); mediana: {f(late.median(), 1)}; máximo: {int(late.max())}.\n"
        )
    else:
        lines.append("_Ainda não há revisões agendadas concluídas._\n")

    lines.append("### 3.6 Evolução dos intervalos de revisão\n")
    first["respondido_em"] = pd.to_datetime(first["respondido_em"], utc=True, errors="coerce")
    iv = first.dropna(subset=["intervalo_depois"]).copy()
    iv["intervalo_depois"] = pd.to_numeric(iv["intervalo_depois"], errors="coerce")
    if not iv.empty:
        iv["semana"] = iv["respondido_em"].dt.tz_convert("America/Sao_Paulo").dt.tz_localize(None).dt.to_period("W-SUN").dt.start_time
        weekly = iv.groupby("semana").agg(revisoes=("intervalo_depois", "size"), media=("intervalo_depois", "mean"), mediana=("intervalo_depois", "median")).reset_index()
        lines.append(md_table(["Semana de", "Revisões", "Intervalo médio (dias)", "Mediana (dias)"], [[r.semana.strftime("%d/%m/%Y"), str(r.revisoes), f(r.media, 1), f(r.mediana, 1)] for r in weekly.itertuples()]) + "\n")
        if len(weekly) >= 2:
            plot_intervals(weekly, figs / "intervalos.png")
            lines.append("![Evolução dos intervalos](graficos/intervalos.png)\n")

    lines.append("### 3.7 Calibração da retenção estimada\n")
    pr = first.copy()
    pr["recordacao_prevista"] = pd.to_numeric(pr["recordacao_prevista"], errors="coerce")
    pr = pr.dropna(subset=["recordacao_prevista"])
    if len(pr) >= 5:
        brier = float(((pr["recordacao_prevista"] - pr["lembrou"].astype(float)) ** 2).mean())
        pr["faixa"] = pd.cut(pr["recordacao_prevista"], bins=[0, 0.5, 0.7, 0.8, 0.9, 0.95, 1.0001], include_lowest=True)
        cal = pr.groupby("faixa", observed=True).agg(n=("lembrou", "size"), prevista=("recordacao_prevista", "mean"), observada=("lembrou", "mean")).reset_index()
        lines.append(f"Escore de Brier: **{f(brier, 3)}** (0 = previsão perfeita; 0,25 = equivalente a chutar 50%).\n")
        lines.append(md_table(["Faixa prevista", "n", "Prevista", "Observada"], [[str(r.faixa), str(r.n), f(r.prevista, pct=True), f(r.observada, pct=True)] for r in cal.itertuples()]) + "\n")
        plot_calibration(cal, figs / "calibracao.png")
        lines.append("![Calibração](graficos/calibracao.png)\n")
    else:
        lines.append("_Poucas revisões de cartões já estudados para avaliar a calibração._\n")


def section_evaluations(folder: Path, lines: list[str]):
    ev = read_dataset(folder, "avaliacoes")
    lines.append("## 4. Qualidade das perguntas (avaliação por especialistas)\n")
    if ev is None or ev.empty:
        lines.append("_Nenhuma avaliação registrada._\n")
        return
    criteria = [("relevancia", "Relevância semântica"), ("fidelidade", "Fidelidade ao texto"), ("clareza", "Clareza"), ("adequacao_dificuldade", "Adequação da dificuldade")]
    for c, _ in criteria:
        ev[c] = pd.to_numeric(ev[c], errors="coerce")
    ev["concorda"] = as_bool(ev["concorda_bloom"])
    lines.append(f"{len(ev)} avaliações de {ev['cartao_id'].nunique()} perguntas por {ev['avaliador'].nunique()} avaliador(es).\n")
    rows = [[label, f(ev[c].mean()), f(ev[c].std(ddof=1)), f(ev[c].median(), 1), f((ev[c] >= 4).mean(), pct=True)] for c, label in criteria]
    rows.append(["Nível de Bloom correto", "—", "—", "—", f(ev["concorda"].mean(), pct=True)])
    lines.append(md_table(["Critério (1–5)", "Média", "DP", "Mediana", "% notas ≥ 4"], rows) + "\n")

    by_bloom = ev.groupby("nivel_bloom").agg(n=("concorda", "size"), relevancia=("relevancia", "mean"), fidelidade=("fidelidade", "mean"), clareza=("clareza", "mean"), bloom=("concorda", "mean")).reset_index()
    lines.append("Por nível de Bloom atribuído pelo gerador:\n")
    lines.append(md_table(["Nível", "n", "Relevância", "Fidelidade", "Clareza", "Bloom correto"], [[r.nivel_bloom, str(r.n), f(r.relevancia), f(r.fidelidade), f(r.clareza), f(r.bloom, pct=True)] for r in by_bloom.itertuples()]) + "\n")

    auto = pd.to_numeric(ev["fidelidade_automatica"], errors="coerce")
    ok = auto.notna() & ev["fidelidade"].notna()
    if ok.sum() >= 5 and auto[ok].nunique() > 1:
        rho = stats.spearmanr(auto[ok], ev.loc[ok, "fidelidade"])
        lines.append(f"Correlação (Spearman) entre a fidelidade automática e a nota de fidelidade dos especialistas: ρ = {f(float(rho.statistic), 3)} (p = {fp(float(rho.pvalue))}).\n")

    evaluators = sorted(ev["avaliador"].unique())
    if len(evaluators) >= 2:
        lines.append("### 4.1 Concordância entre avaliadores (kappa de Cohen ponderado quadraticamente)\n")
        rows = []
        for i in range(len(evaluators)):
            for j in range(i + 1, len(evaluators)):
                a = ev[ev["avaliador"] == evaluators[i]].set_index("cartao_id")
                b = ev[ev["avaliador"] == evaluators[j]].set_index("cartao_id")
                common = a.index.intersection(b.index)
                if len(common) < 5:
                    rows.append([f"{evaluators[i]} × {evaluators[j]}", str(len(common)), "—", "—", "—", "—", "menos de 5 perguntas em comum"])
                    continue
                kappas = [f(quadratic_weighted_kappa(a.loc[common, c].to_numpy(), b.loc[common, c].to_numpy())) for c, _ in criteria]
                rows.append([f"{evaluators[i]} × {evaluators[j]}", str(len(common)), *kappas, ""])
        lines.append(md_table(["Par", "Perguntas", "Relevância", "Fidelidade", "Clareza", "Dificuldade", "Obs."], rows) + "\n")
        lines.append("Interpretação usual (Landis & Koch, 1977): < 0,20 fraca; 0,21–0,40 razoável; 0,41–0,60 moderada; 0,61–0,80 substancial; > 0,80 quase perfeita.\n")


def section_generation(folder: Path, lines: list[str]):
    gen = read_dataset(folder, "geracoes")
    lines.append("## 5. Geração automática de perguntas (LLM)\n")
    if gen is None or gen.empty:
        lines.append("_Nenhuma geração registrada._\n")
        return
    for c in ("solicitadas", "criadas", "rejeitadas", "tokens_entrada", "tokens_saida", "latencia_ms"):
        gen[c] = pd.to_numeric(gen[c], errors="coerce")
    rows = []
    for (prov, model), sub in gen.groupby(["provedor", "modelo"]):
        total = sub["criadas"].sum() + sub["rejeitadas"].sum()
        rows.append(
            [
                f"{prov} / {model}",
                str(len(sub)),
                str(int(sub["solicitadas"].sum())),
                str(int(sub["criadas"].sum())),
                f(sub["rejeitadas"].sum() / total, pct=True) if total else "—",
                f((sub["status"] == "succeeded").mean(), pct=True),
                f(sub["latencia_ms"].mean() / 1000, 1) + " s",
                str(int((sub["tokens_entrada"] + sub["tokens_saida"]).sum())),
            ]
        )
    lines.append(md_table(["Provedor / modelo", "Gerações", "Pedidas", "Criadas", "Descartadas", "Sucesso", "Latência média", "Tokens"], rows) + "\n")


def build_report(data: Path, out: Path) -> Path:
    out.mkdir(parents=True, exist_ok=True)
    figs = out / "graficos"
    figs.mkdir(exist_ok=True)
    lines = [
        "# Relatório de análise — validação da plataforma Engrama\n",
        f"Gerado a partir dos dados exportados em `{data}`. Nível de significância: α = {f(ALPHA)}.\n",
        "> Com amostras pequenas (5 a 10 participantes), os testes têm baixo poder estatístico: "
        "trate os resultados como exploratórios (estudo piloto) e dê destaque aos tamanhos de efeito.\n",
    ]
    section_retention(data, out, figs, lines)
    section_sus(data, lines)
    section_logs(data, figs, lines)
    section_evaluations(data, lines)
    section_generation(data, lines)
    report = out / "relatorio.md"
    report.write_text("\n".join(lines), encoding="utf-8")
    return report


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Análise estatística da validação da plataforma Engrama.")
    parser.add_argument("--dados", type=Path, default=Path("exportacao"), help="pasta com os CSVs exportados")
    parser.add_argument("--saida", type=Path, default=Path("resultado"), help="pasta onde salvar o relatório")
    args = parser.parse_args(argv)
    if not args.dados.exists():
        print(f"Pasta de dados não encontrada: {args.dados}", file=sys.stderr)
        return 1
    report = build_report(args.dados, args.saida)
    print(f"Relatório gerado em: {report}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
