#!/usr/bin/env python3
"""
Análise de sensibilidade: repete a simulação da coorte com sementes diferentes e
resume a distribuição do efeito estimado (ANCOVA e g de Hedges no pós-teste) e o
poder empírico (proporção de réplicas com p < 0,05). Dados SIMULADOS.

Uso: python replicas.py [--n 100] [--saida resultado_complementar/replicas.json]
"""
import argparse
import json
import math
import tempfile
from pathlib import Path

import numpy as np
import pandas as pd
from scipy import stats

import simular_coorte as S


def resumo(pasta: Path) -> dict:
    p = pd.read_csv(pasta / "participantes.csv", encoding="utf-8-sig")
    p["teste_pos"] = pd.to_numeric(p["teste_pos"], errors="coerce")
    c = p.dropna(subset=["teste_pos"])
    y = c["teste_pos"].to_numpy() * 100
    X = np.column_stack([np.ones(len(c)), (c["grupo"] == "experimental").astype(float), c["teste_pre"] * 100])
    beta, *_ = np.linalg.lstsq(X, y, rcond=None)
    res = y - X @ beta
    gl = len(c) - 3
    cov = (res @ res / gl) * np.linalg.inv(X.T @ X)
    t = beta[1] / math.sqrt(cov[1, 1])
    e = c[c.grupo == "experimental"]["teste_pos"].to_numpy()
    k = c[c.grupo == "control"]["teste_pos"].to_numpy()
    sp = math.sqrt(((len(e) - 1) * e.var(ddof=1) + (len(k) - 1) * k.var(ddof=1)) / (len(e) + len(k) - 2))
    g = (e.mean() - k.mean()) / sp * (1 - 3 / (4 * (len(e) + len(k)) - 9))
    return {"ancova": float(beta[1]), "p": float(2 * stats.t.sf(abs(t), gl)), "g": float(g)}


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--n", type=int, default=100)
    ap.add_argument("--saida", type=Path, default=Path(__file__).parent / "resultado_complementar" / "replicas.json")
    a = ap.parse_args()
    linhas = []
    with tempfile.TemporaryDirectory() as tmp:
        for semente in range(1, a.n + 1):
            pasta = Path(tmp) / str(semente)
            import contextlib, io
            with contextlib.redirect_stdout(io.StringIO()):
                S.main(["--semente", str(semente), "--saida", str(pasta)])
            linhas.append({"semente": semente, **resumo(pasta)})
    df = pd.DataFrame(linhas)
    out = {
        "n_replicas": a.n,
        "g_media": float(df.g.mean()),
        "g_p2_5": float(df.g.quantile(0.025)),
        "g_p97_5": float(df.g.quantile(0.975)),
        "g_min": float(df.g.min()),
        "g_max": float(df.g.max()),
        "ancova_media": float(df.ancova.mean()),
        "ancova_p2_5": float(df.ancova.quantile(0.025)),
        "ancova_p97_5": float(df.ancova.quantile(0.975)),
        "poder_empirico": float((df.p < 0.05).mean()),
    }
    a.saida.parent.mkdir(parents=True, exist_ok=True)
    a.saida.write_text(json.dumps(out, ensure_ascii=False, indent=2), encoding="utf-8")
    print(json.dumps(out, ensure_ascii=False, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
