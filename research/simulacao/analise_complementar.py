#!/usr/bin/env python3
"""
Análises complementares da coorte SIMULADA (ver simular_coorte.py):
moderação pela modalidade (presencial × EAD), efeito dos grupos de estudo no
engajamento, usabilidade por subgrupo e os gráficos usados no Trabalho de
Graduação. Reaproveita as funções estatísticas de ../analise.py.

Uso: python analise_complementar.py [--dados dados] [--saida resultado_complementar]
"""
from __future__ import annotations

import argparse
import json
import math
import sys
from pathlib import Path

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np
import pandas as pd
from scipy import stats

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
import analise as A  # noqa: E402

AZUL, LARANJA, AQUA, VIOLETA = "#2a78d6", "#eb6834", "#1baf7a", "#4a3aa7"
TINTA, TINTA2, MUTED, GRADE = "#0b0b0b", "#52514e", "#898781", "#e4e3df"
BLOOM = ["remember", "understand", "apply", "analyze", "evaluate", "create"]
BLOOM_PT = {
    "remember": "Lembrar",
    "understand": "Compreender",
    "apply": "Aplicar",
    "analyze": "Analisar",
    "evaluate": "Avaliar",
    "create": "Criar",
}


def estilo():
    plt.rcParams.update(
        {
            "font.family": "Liberation Sans",
            "font.size": 9,
            "axes.edgecolor": MUTED,
            "axes.labelcolor": TINTA2,
            "axes.titlesize": 10,
            "axes.spines.top": False,
            "axes.spines.right": False,
            "xtick.color": TINTA2,
            "ytick.color": TINTA2,
            "axes.grid": True,
            "grid.color": GRADE,
            "grid.linewidth": 0.6,
            "legend.frameon": False,
            "savefig.dpi": 300,
            "savefig.bbox": "tight",
            "figure.facecolor": "white",
        }
    )


def br(x: float, d: int = 1) -> str:
    return f"{x:.{d}f}".replace(".", ",").replace("-", "−")


def ic_media(x: np.ndarray) -> tuple[float, float, float]:
    x = np.asarray(x, float)
    m = float(x.mean())
    h = float(stats.t.ppf(0.975, len(x) - 1) * x.std(ddof=1) / math.sqrt(len(x)))
    return m, m - h, m + h


def hedges_g(a: np.ndarray, b: np.ndarray) -> tuple[float, float, float]:
    n1, n2 = len(a), len(b)
    sp = math.sqrt(((n1 - 1) * a.var(ddof=1) + (n2 - 1) * b.var(ddof=1)) / (n1 + n2 - 2))
    d = (a.mean() - b.mean()) / sp
    g = d * (1 - 3 / (4 * (n1 + n2) - 9))
    se = math.sqrt((n1 + n2) / (n1 * n2) + g**2 / (2 * (n1 + n2)))
    return float(g), float(g - 1.96 * se), float(g + 1.96 * se)


def welch(a: np.ndarray, b: np.ndarray) -> dict:
    t, p = stats.ttest_ind(a, b, equal_var=False)
    v1, v2 = a.var(ddof=1) / len(a), b.var(ddof=1) / len(b)
    gl = (v1 + v2) ** 2 / (v1**2 / (len(a) - 1) + v2**2 / (len(b) - 1))
    g, gi, gs = hedges_g(a, b)
    dif = a.mean() - b.mean()
    se = math.sqrt(v1 + v2)
    q = stats.t.ppf(0.975, gl)
    return {
        "t": float(t),
        "gl": float(gl),
        "p": float(p),
        "g": g,
        "g_ic": [gi, gs],
        "dif": float(dif),
        "dif_ic": [float(dif - q * se), float(dif + q * se)],
        "n": [len(a), len(b)],
    }


def ols(y: np.ndarray, X: np.ndarray) -> dict:
    beta, *_ = np.linalg.lstsq(X, y, rcond=None)
    res = y - X @ beta
    n, k = X.shape
    s2 = float(res @ res / (n - k))
    cov = s2 * np.linalg.inv(X.T @ X)
    return {"beta": beta, "cov": cov, "gl": n - k, "rss": float(res @ res)}


def coef(m: dict, c: np.ndarray) -> dict:
    est = float(c @ m["beta"])
    se = float(math.sqrt(c @ m["cov"] @ c))
    t = est / se
    p = float(2 * stats.t.sf(abs(t), m["gl"]))
    q = stats.t.ppf(0.975, m["gl"])
    return {"est": est, "ic": [est - q * se, est + q * se], "t": t, "p": p, "gl": m["gl"]}


def main(argv=None) -> int:
    ap = argparse.ArgumentParser()
    base = Path(__file__).resolve().parent
    ap.add_argument("--dados", type=Path, default=base / "dados")
    ap.add_argument("--saida", type=Path, default=base / "resultado_complementar")
    args = ap.parse_args(argv)
    out = args.saida
    (out / "graficos").mkdir(parents=True, exist_ok=True)
    estilo()
    R: dict = {}

    part = pd.read_csv(args.dados / "participantes.csv", encoding="utf-8-sig")
    perf = pd.read_csv(args.dados / "perfil_simulado.csv", encoding="utf-8-sig", keep_default_na=False)
    rev = pd.read_csv(args.dados / "revisoes.csv", encoding="utf-8-sig", low_memory=False)
    sus = pd.read_csv(args.dados / "sus.csv", encoding="utf-8-sig")
    aval = pd.read_csv(args.dados / "avaliacoes.csv", encoding="utf-8-sig", keep_default_na=False)
    # A modalidade vem da exportação da plataforma (coluna informada no cadastro); exportações antigas,
    # sem a coluna, recorrem ao perfil simulado. Idade, condição e dia de abandono são variáveis do
    # modelo de simulação (no estudo real: questionário de caracterização e registros de uso).
    if "modalidade" not in part.columns:
        part = part.merge(perf[["participante", "modalidade"]], on="participante")
    df = part.merge(perf[["participante", "idade", "condicao", "grupo_estudo", "abandonou_no_dia", "dias_estudados_lista"]], on="participante")
    df["teste_pos"] = pd.to_numeric(df["teste_pos"], errors="coerce")
    df["exp"] = (df["grupo"] == "experimental").astype(float)
    df["ead"] = (df["modalidade"] == "ead").astype(float)

    # ------------------------------------------------------------------ amostra
    am = []
    for g in ("experimental", "control"):
        for mod in ("presencial", "ead"):
            s = df[(df["grupo"] == g) & (df["modalidade"] == mod)]
            am.append(
                {
                    "grupo": g,
                    "modalidade": mod,
                    "n": int(len(s)),
                    "idade_media": float(s["idade"].mean()),
                    "idade_dp": float(s["idade"].std()),
                    "pos_concluido": int(s["teste_pos"].notna().sum()),
                    "sus_respondido": int(s["sus"].notna().sum()) if g == "experimental" else 0,
                }
            )
    R["amostra"] = am
    R["idade"] = {
        mod: {"media": float(df[df.modalidade == mod].idade.mean()), "dp": float(df[df.modalidade == mod].idade.std()),
              "min": int(df[df.modalidade == mod].idade.min()), "max": int(df[df.modalidade == mod].idade.max())}
        for mod in ("presencial", "ead")
    }
    R["n_pos"] = int(df["teste_pos"].notna().sum())

    # ---------------------------------------------------------------- retenção
    cc = df.dropna(subset=["teste_pos"]).copy()
    desc = {}
    for g in ("experimental", "control"):
        s = df[df.grupo == g]
        sc = cc[cc.grupo == g]
        desc[g] = {
            "pre": ic_media(s["teste_pre"].to_numpy() * 100),
            "pre_dp": float(s["teste_pre"].std() * 100),
            "pos": ic_media(sc["teste_pos"].to_numpy() * 100),
            "pos_dp": float(sc["teste_pos"].std() * 100),
            "ganho": ic_media((sc["teste_pos"] - sc["teste_pre"]).to_numpy() * 100),
            "ganho_dp": float((sc["teste_pos"] - sc["teste_pre"]).std() * 100),
            "n_pre": int(len(s)),
            "n_pos": int(len(sc)),
        }
        pr = stats.ttest_rel(sc["teste_pos"], sc["teste_pre"])
        diff = (sc["teste_pos"] - sc["teste_pre"]).to_numpy()
        desc[g]["pareado"] = {"t": float(pr.statistic), "p": float(pr.pvalue), "gl": len(sc) - 1, "dz": float(diff.mean() / diff.std(ddof=1))}
    R["retencao"] = desc
    e, c = cc[cc.grupo == "experimental"], cc[cc.grupo == "control"]
    R["pre_equivalencia"] = welch(df[df.grupo == "experimental"]["teste_pre"].to_numpy() * 100, df[df.grupo == "control"]["teste_pre"].to_numpy() * 100)
    R["pos_welch"] = welch(e["teste_pos"].to_numpy() * 100, c["teste_pos"].to_numpy() * 100)
    R["ganho_welch"] = welch((e["teste_pos"] - e["teste_pre"]).to_numpy() * 100, (c["teste_pos"] - c["teste_pre"]).to_numpy() * 100)
    R["shapiro_pos"] = {g: float(stats.shapiro(cc[cc.grupo == g]["teste_pos"]).pvalue) for g in ("experimental", "control")}
    R["levene_pos"] = float(stats.levene(e["teste_pos"], c["teste_pos"]).pvalue)
    y = cc["teste_pos"].to_numpy() * 100
    X = np.column_stack([np.ones(len(cc)), cc["exp"], cc["teste_pre"] * 100])
    full = ols(y, X)
    red = ols(y, X[:, [0, 2]])
    anc = coef(full, np.array([0, 1, 0]))
    anc["eta2_parcial"] = (red["rss"] - full["rss"]) / ((red["rss"] - full["rss"]) + full["rss"])
    anc["coef_pre"] = coef(full, np.array([0, 0, 1]))
    R["ancova"] = anc
    # moderação pela modalidade
    Xm = np.column_stack([np.ones(len(cc)), cc["exp"], cc["teste_pre"] * 100, cc["ead"], cc["exp"] * cc["ead"]])
    mm = ols(y, Xm)
    R["moderacao"] = {
        "interacao": coef(mm, np.array([0, 0, 0, 0, 1])),
        "efeito_presencial": coef(mm, np.array([0, 1, 0, 0, 0])),
        "efeito_ead": coef(mm, np.array([0, 1, 0, 0, 1])),
        "diferenca_ead_no_controle": coef(mm, np.array([0, 0, 0, 1, 0])),
    }
    por_mod = {}
    for mod in ("presencial", "ead"):
        s = cc[cc.modalidade == mod]
        por_mod[mod] = {
            g: {"pos": ic_media(s[s.grupo == g]["teste_pos"].to_numpy() * 100), "n": int((s.grupo == g).sum())}
            for g in ("experimental", "control")
        }
    R["pos_por_modalidade"] = por_mod

    # ------------------------------------------------------------- engajamento
    ex = df[df.grupo == "experimental"].copy()
    ex["dias"] = ex["dias_com_estudo"].astype(float)
    ex["pont"] = pd.to_numeric(ex["pontualidade"], errors="coerce") * 100
    ex["abandonou"] = ex["abandonou_no_dia"].astype(str).str.len() > 0

    def semanas(lista: str) -> list[int]:
        dias = [int(x) for x in str(lista).split()] if str(lista).strip() else []
        return [sum(1 for d in dias if 7 * w <= d < 7 * (w + 1)) for w in range(3)]

    sem = np.array([semanas(x) for x in ex["dias_estudados_lista"]])
    for w in range(3):
        ex[f"sem{w + 1}"] = sem[:, w]
    eng = {}
    for cond in ("grupo_estudo", "individual"):
        s = ex[ex.condicao == cond]
        eng[cond] = {
            "n": int(len(s)),
            "dias": ic_media(s["dias"].to_numpy()),
            "dias_dp": float(s["dias"].std()),
            "revisoes": ic_media(s["revisoes"].astype(float).to_numpy()),
            "revisoes_dp": float(s["revisoes"].astype(float).std()),
            "pontualidade": float(s["pont"].mean()),
            "pontualidade_dp": float(s["pont"].std()),
            "abandono": int(s["abandonou"].sum()),
            "semanas": [ic_media(s[f"sem{w + 1}"].to_numpy()) for w in range(3)],
            "meta_semanal": [float((s[f"sem{w + 1}"] >= 4).mean() * 100) for w in range(3)],
        }
    R["engajamento"] = eng
    a_, b_ = ex[ex.condicao == "grupo_estudo"], ex[ex.condicao == "individual"]
    R["engaj_testes"] = {
        "dias": welch(a_["dias"].to_numpy(), b_["dias"].to_numpy()),
        "revisoes": welch(a_["revisoes"].astype(float).to_numpy(), b_["revisoes"].astype(float).to_numpy()),
        "pontualidade": welch(a_["pont"].dropna().to_numpy(), b_["pont"].dropna().to_numpy()),
        "abandono_fisher": float(stats.fisher_exact([[int(a_.abandonou.sum()), int((~a_.abandonou).sum())], [int(b_.abandonou.sum()), int((~b_.abandonou).sum())]])[1]),
    }
    engm = {}
    for mod in ("presencial", "ead"):
        s = ex[ex.modalidade == mod]
        engm[mod] = {
            "n": int(len(s)),
            "dias": ic_media(s["dias"].to_numpy()),
            "dias_dp": float(s["dias"].std()),
            "revisoes": float(s["revisoes"].astype(float).mean()),
            "pontualidade": float(s["pont"].mean()),
            "abandono": int(s["abandonou"].sum()),
        }
    engm["teste_dias"] = welch(ex[ex.modalidade == "presencial"]["dias"].to_numpy(), ex[ex.modalidade == "ead"]["dias"].to_numpy())
    R["engajamento_modalidade"] = engm
    # pós-teste por condição (dentro do experimental), ANCOVA com o pré
    ecc = ex.dropna(subset=["teste_pos"])
    yy = ecc["teste_pos"].to_numpy() * 100
    XX = np.column_stack([np.ones(len(ecc)), (ecc["condicao"] == "grupo_estudo").astype(float), ecc["teste_pre"] * 100])
    R["pos_condicao_ancova"] = coef(ols(yy, XX), np.array([0, 1, 0]))
    R["pos_condicao"] = {
        cond: {"pos": ic_media(ecc[ecc.condicao == cond]["teste_pos"].to_numpy() * 100), "n": int((ecc.condicao == cond).sum())}
        for cond in ("grupo_estudo", "individual")
    }
    rho, prho = stats.spearmanr(ecc["dias"], ecc["teste_pos"])
    R["dose_resposta"] = {"rho": float(rho), "p": float(prho), "n": int(len(ecc))}

    # --------------------------------------------------------------------- SUS
    sus = sus.merge(part[["participante", "modalidade"]], on="participante").merge(perf[["participante", "condicao"]], on="participante")
    s_all = sus["pontuacao_sus"].to_numpy(float)
    R["sus"] = {
        "geral": ic_media(s_all),
        "dp": float(s_all.std(ddof=1)),
        "mediana": float(np.median(s_all)),
        "n": int(len(s_all)),
        "pct_acima_68": float((s_all > 68).mean() * 100),
        "pct_bom_ou_melhor": float((s_all >= 71.4).mean() * 100),
        "pct_excelente": float((s_all >= 85.5).mean() * 100),
        "adjetivo": A.sus_adjective(float(s_all.mean())),
        "itens": [float(sus[f"q{k}"].mean()) for k in range(1, 11)],
        "por_modalidade": {m: {"media": float(sus[sus.modalidade == m].pontuacao_sus.mean()), "dp": float(sus[sus.modalidade == m].pontuacao_sus.std()), "n": int((sus.modalidade == m).sum())} for m in ("presencial", "ead")},
        "por_condicao": {m: {"media": float(sus[sus.condicao == m].pontuacao_sus.mean()), "dp": float(sus[sus.condicao == m].pontuacao_sus.std()), "n": int((sus.condicao == m).sum())} for m in ("grupo_estudo", "individual")},
    }
    R["sus"]["teste_modalidade"] = welch(sus[sus.modalidade == "presencial"].pontuacao_sus.to_numpy(float), sus[sus.modalidade == "ead"].pontuacao_sus.to_numpy(float))

    # ------------------------------------------------------ logs: Bloom e calibração
    first = rev[rev["nota"].notna() & ~A.as_bool(rev["repeticao_mesmo_dia"]) & ~A.as_bool(rev["pratica_livre"])].copy()
    first["lembrou"] = first["nota"] >= 3
    R["logs"] = {
        "respostas": int(len(first)),
        "redrill": int(A.as_bool(rev["repeticao_mesmo_dia"]).sum()),
        "acerto_geral": float(first["lembrou"].mean() * 100),
        "bloom": {b: {"n": int((first.nivel_bloom == b).sum()), "acerto": float(first[first.nivel_bloom == b]["lembrou"].mean() * 100)} for b in BLOOM},
        "tipo": {t: {"n": int((first.tipo_questao == t).sum()), "acerto": float(first[first.tipo_questao == t]["lembrou"].mean() * 100), "nota": float(first[first.tipo_questao == t]["nota"].mean())} for t in ("multiple_choice", "true_false", "short_answer")},
        "dificuldade": {int(d): {"n": int((first.dificuldade == d).sum()), "acerto": float(first[first.dificuldade == d]["lembrou"].mean() * 100)} for d in sorted(first.dificuldade.unique())},
        "notas": {int(q): int((first.nota == q).sum()) for q in range(6)},
    }
    ag = first[first["dias_atraso"].notna() & (first["dias_atraso"].astype(str) != "")].copy()
    ag["dias_atraso"] = pd.to_numeric(ag["dias_atraso"], errors="coerce")
    R["logs"]["pontualidade"] = {"n": int(len(ag)), "no_dia": float((ag.dias_atraso == 0).mean() * 100), "atraso_medio": float(ag.dias_atraso.mean())}
    iv = pd.to_numeric(first["intervalo_depois"], errors="coerce")
    first["semana"] = pd.to_datetime(first["respondido_em"], utc=True, format="ISO8601").dt.tz_convert("America/Sao_Paulo").dt.day.map(lambda d: 1 + (d - 3) // 7)
    R["logs"]["intervalo_semana"] = {int(w): {"n": int(len(g)), "media": float(pd.to_numeric(g["intervalo_depois"]).mean())} for w, g in first.groupby("semana")}
    pr = first.copy()
    pr["prev"] = pd.to_numeric(pr["recordacao_prevista"], errors="coerce")
    pr = pr.dropna(subset=["prev"])
    brier = float(((pr["prev"] - pr["lembrou"].astype(float)) ** 2).mean())
    pr["faixa"] = pd.cut(pr["prev"], bins=[0, 0.6, 0.7, 0.8, 0.85, 0.9, 0.95, 1.0001], include_lowest=True)
    cal = pr.groupby("faixa", observed=True).agg(n=("lembrou", "size"), prevista=("prev", "mean"), observada=("lembrou", "mean")).reset_index()
    R["calibracao"] = {"brier": brier, "n": int(len(pr)), "media_prevista": float(pr["prev"].mean() * 100), "media_observada": float(pr["lembrou"].mean() * 100),
                       "faixas": [{"faixa": str(r.faixa), "n": int(r.n), "prevista": float(r.prevista * 100), "observada": float(r.observada * 100)} for r in cal.itertuples()]}

    # --------------------------------------------------- avaliação por especialistas
    crit = ["relevancia", "fidelidade", "clareza", "adequacao_dificuldade"]
    for k in crit:
        aval[k] = pd.to_numeric(aval[k])
    concorda = A.as_bool(aval["concorda_bloom"])
    ev = {k: {"media": float(aval[k].mean()), "dp": float(aval[k].std()), "pct4": float((aval[k] >= 4).mean() * 100)} for k in crit}
    ev["bloom_concorda"] = float(concorda.mean() * 100)
    ev["bloom_por_nivel"] = {b: {"n": int((aval.nivel_bloom == b).sum()), "concorda": float(concorda[aval.nivel_bloom == b].mean() * 100)} for b in BLOOM}
    avs = sorted(aval["avaliador"].unique())
    kap = {}
    for i in range(len(avs)):
        for j in range(i + 1, len(avs)):
            a1 = aval[aval.avaliador == avs[i]].set_index("cartao_id")
            a2 = aval[aval.avaliador == avs[j]].set_index("cartao_id")
            idx = a1.index.intersection(a2.index)
            kap[f"{avs[i]}×{avs[j]}"] = {k: A.quadratic_weighted_kappa(a1.loc[idx, k].to_numpy(int), a2.loc[idx, k].to_numpy(int)) for k in crit}
    ev["kappa"] = kap
    ev["kappa_medio"] = {k: float(np.mean([kap[p][k] for p in kap])) for k in crit}
    fa = pd.to_numeric(aval["fidelidade_automatica"], errors="coerce")
    rs, ps = stats.spearmanr(fa, aval["fidelidade"])
    ev["spearman_fidelidade"] = {"rho": float(rs), "p": float(ps)}
    ev["n_perguntas"] = int(aval["cartao_id"].nunique())
    ev["n_avaliacoes"] = int(len(aval))
    ev["pct_fidelidade_auto_1"] = float((aval.drop_duplicates("cartao_id")["fidelidade_automatica"].astype(float) >= 0.999).mean() * 100)
    R["especialistas"] = ev

    (out / "numeros.json").write_text(json.dumps(R, ensure_ascii=False, indent=2, default=float), encoding="utf-8")

    # ================================================================ gráficos
    G = out / "graficos"
    # 1. retenção pré × pós
    fig, ax = plt.subplots(figsize=(6.3, 3.4))
    for g, cor, mk, ls, rot in (("experimental", AZUL, "o", "-", "Experimental"), ("control", LARANJA, "s", "--", "Controle")):
        d = R["retencao"][g]
        ys = [d["pre"][0], d["pos"][0]]
        err = [[d["pre"][0] - d["pre"][1], d["pos"][0] - d["pos"][1]], [d["pre"][2] - d["pre"][0], d["pos"][2] - d["pos"][0]]]
        ax.errorbar([0, 1], ys, yerr=err, color=cor, marker=mk, ms=7, lw=2, ls=ls, capsize=4, mec="white", mew=1.5, zorder=3)
        ax.annotate(f"{rot}: {br(ys[1])}%", (1, ys[1]), xytext=(10, 0), textcoords="offset points", va="center", color=TINTA, fontsize=9)
        abaixo = d["pre"][0] <= R["retencao"]["control" if g == "experimental" else "experimental"]["pre"][0]
        ax.annotate(f"{rot}: {br(ys[0])}%", (0, ys[0]), xytext=(-12, -9 if abaixo else 9), textcoords="offset points", ha="right", va="center", color=TINTA2, fontsize=8)
    ax.set_xticks([0, 1], ["Pré-teste (dia 0)", "Pós-teste (dia 28)"])
    ax.set_xlim(-0.75, 1.75)
    ax.set_ylim(0, 100)
    ax.set_ylabel("Acertos no teste de retenção (%)")
    ax.grid(axis="x", visible=False)
    fig.savefig(G / "retencao_pre_pos.png")
    plt.close(fig)

    # 2. efeito ajustado por modalidade (forest)
    fig, ax = plt.subplots(figsize=(6.3, 2.2))
    linhas = [("Todos os participantes", R["ancova"]), ("Cursos presenciais", R["moderacao"]["efeito_presencial"]), ("Cursos EAD", R["moderacao"]["efeito_ead"])]
    for i, (rot, cf) in enumerate(linhas):
        yv = len(linhas) - 1 - i
        ax.plot(cf["ic"], [yv, yv], color=AZUL if i == 0 else TINTA2, lw=2, solid_capstyle="round")
        ax.plot(cf["est"], yv, marker="D" if i == 0 else "o", ms=8, color=AZUL if i == 0 else TINTA2, mec="white", mew=1.5)
        ax.annotate(f"{br(cf['est'])} p.p. [{br(cf['ic'][0])}; {br(cf['ic'][1])}]", (cf["ic"][1], yv), xytext=(8, 0), textcoords="offset points", va="center", fontsize=8.5, color=TINTA)
    ax.axvline(0, color=MUTED, lw=1, ls=":")
    ax.set_yticks(range(len(linhas)), [r for r, _ in reversed(linhas)])
    ax.set_xlabel("Diferença ajustada no pós-teste, experimental − controle (pontos percentuais, IC 95%)")
    ax.set_xlim(min(-4, min(c["ic"][0] for _, c in linhas) - 1), max(c["ic"][1] for _, c in linhas) + 9)
    ax.grid(axis="y", visible=False)
    fig.savefig(G / "efeito_modalidade.png")
    plt.close(fig)

    # 3. engajamento semanal por condição
    fig, ax = plt.subplots(figsize=(6.3, 3.2))
    for cond, cor, mk, ls, rot in (("grupo_estudo", AQUA, "o", "-", "Com grupo de estudo"), ("individual", VIOLETA, "s", "--", "Individual")):
        sv = R["engajamento"][cond]["semanas"]
        ys = [s[0] for s in sv]
        err = [[s[0] - s[1] for s in sv], [s[2] - s[0] for s in sv]]
        ax.errorbar([1, 2, 3], ys, yerr=err, color=cor, marker=mk, ms=7, lw=2, ls=ls, capsize=4, mec="white", mew=1.5, label=rot)
        ax.annotate(rot, (3, ys[-1]), xytext=(10, 0), textcoords="offset points", va="center", fontsize=9, color=TINTA)
    ax.axhline(4, color=MUTED, lw=1, ls=":")
    ax.annotate("meta semanal: 4 dias", (4.05, 4), xytext=(0, 3), textcoords="offset points", ha="right", va="bottom", fontsize=8, color=TINTA2)
    ax.set_xticks([1, 2, 3], ["Semana 1", "Semana 2", "Semana 3"])
    ax.set_xlim(0.8, 4.1)
    ax.set_ylim(0, 7)
    ax.set_ylabel("Dias com estudo na semana (média)")
    ax.grid(axis="x", visible=False)
    fig.savefig(G / "engajamento_semanal.png")
    plt.close(fig)

    # 4. distribuição do SUS
    fig, ax = plt.subplots(figsize=(6.3, 3.0))
    faixas = [(20, 35.7, "Péssimo"), (35.7, 50.9, "Ruim"), (50.9, 71.4, "Razoável (OK)"), (71.4, 85.5, "Bom"), (85.5, 100, "Excelente")]
    for i, (x0, x1, rot) in enumerate(faixas):
        if i % 2:
            ax.axvspan(x0, x1, color="#f0efec", zorder=0, lw=0)
        ax.text((x0 + x1) / 2, 1.02, rot, transform=ax.get_xaxis_transform(), ha="center", va="bottom", fontsize=8, color=TINTA2)
    ax.hist(s_all, bins=np.arange(20, 102.5, 5), color=AZUL, edgecolor="white", linewidth=1.5, zorder=2)
    ax.axvline(s_all.mean(), color=LARANJA, lw=2, zorder=3)
    ax.annotate(f"média = {br(s_all.mean())}", (s_all.mean(), 0.88), xycoords=("data", "axes fraction"), xytext=(-5, 0), textcoords="offset points", ha="right", fontsize=8.5, color=TINTA, zorder=4, bbox=dict(boxstyle="square,pad=0.15", fc="white", ec="none"))
    ax.set_xlabel("Pontuação SUS (0–100); faixas pelos adjetivos de Bangor, Kortum e Miller (2009)")
    ax.set_ylabel("Participantes")
    ax.set_xlim(20, 100)
    ax.grid(axis="x", visible=False)
    fig.savefig(G / "sus_distribuicao.png")
    plt.close(fig)

    # 5. calibração
    fig, ax = plt.subplots(figsize=(4.6, 4.0))
    ax.plot([50, 100], [50, 100], color=MUTED, lw=1, ls=":")
    cf = R["calibracao"]["faixas"]
    nmax = max(x["n"] for x in cf)
    ax.scatter([x["prevista"] for x in cf], [x["observada"] for x in cf], s=[30 + 250 * x["n"] / nmax for x in cf], color=AZUL, edgecolor="white", linewidth=1.5, zorder=3)
    ax.plot([x["prevista"] for x in cf], [x["observada"] for x in cf], color=AZUL, lw=1.2, alpha=0.6)
    ax.plot([40, 50], [40, 50], color=MUTED, lw=1, ls=":")
    ax.annotate("calibração perfeita", (93, 95), fontsize=8, color=TINTA2, ha="right")
    ax.set_xlim(40, 100)
    ax.set_ylim(40, 100)
    ax.set_xlabel("Retenção estimada pela plataforma (%)")
    ax.set_ylabel("Acertos observados (%)")
    fig.savefig(G / "calibracao.png")
    plt.close(fig)

    # 6. acerto por nível de Bloom
    fig, ax = plt.subplots(figsize=(6.3, 2.8))
    vals = [R["logs"]["bloom"][b]["acerto"] for b in BLOOM]
    ypos = np.arange(len(BLOOM))[::-1]
    ax.barh(ypos, vals, color=AZUL, height=0.62)
    for yv, v, b in zip(ypos, vals, BLOOM):
        ax.annotate(f"{br(v)}%  (n = {R['logs']['bloom'][b]['n']:,})".replace(",", ".").replace(".", ",", 1), (v, yv), xytext=(5, 0), textcoords="offset points", va="center", fontsize=8.5, color=TINTA)
    ax.set_yticks(ypos, [BLOOM_PT[b] for b in BLOOM])
    ax.set_xlim(0, 100)
    ax.set_xlabel("Respostas com nota ≥ 3 (%)")
    ax.grid(axis="y", visible=False)
    fig.savefig(G / "acerto_bloom.png")
    plt.close(fig)

    print(json.dumps({k: R[k] for k in ("ancova", "pos_welch", "moderacao")}, ensure_ascii=False, default=float)[:1500])
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
