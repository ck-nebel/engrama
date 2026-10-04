"""Testes do script de análise (python -m unittest test_analise.py)."""
from __future__ import annotations

import tempfile
import unittest
from pathlib import Path

import numpy as np
import pandas as pd
from scipy import stats

import analise


def write_synthetic_exports(folder: Path, seed: int = 7) -> None:
    """Dados SIMULADOS apenas para testar o script (efeito conhecido)."""
    rng = np.random.default_rng(seed)
    rows = []
    for i in range(8):
        grupo = "experimental" if i < 4 else "control"
        pre = float(np.clip(rng.normal(0.35, 0.08), 0, 1))
        gain = rng.normal(0.35 if grupo == "experimental" else 0.10, 0.05)
        post = float(np.clip(pre + gain, 0, 1))
        for fase, score in (("pre", pre), ("post", post)):
            rows.append(
                {
                    "participante": f"P-{i:05d}",
                    "grupo": grupo,
                    "teste_id": "t1",
                    "teste": "Teste",
                    "fase": fase,
                    "iniciado_em": "2026-10-01T12:00:00Z",
                    "enviado_em": "2026-10-01T12:20:00Z",
                    "itens": 10,
                    "pontuacao": score,
                }
            )
    pd.DataFrame(rows).to_csv(folder / "engrama-testes-2026-10-30.csv", index=False)

    sus = []
    for i in range(8):
        answers = [4, 2, 4, 2, 4, 2, 4, 2, 4, 2]
        sus.append({"participante": f"P-{i:05d}", "grupo": "experimental" if i < 4 else "control", "respondido_em": "2026-10-20T10:00:00Z", **{f"q{k + 1}": a for k, a in enumerate(answers)}, "pontuacao_sus": 75.0, "comentario": ""})
    # Conta de piloto (sem grupo): não deve entrar nas análises
    sus.append({"participante": "P-PILOT", "grupo": "", "respondido_em": "2026-09-20T10:00:00Z", **{f"q{k + 1}": 1 for k in range(10)}, "pontuacao_sus": 50.0, "comentario": ""})
    pd.DataFrame(sus).to_csv(folder / "sus.csv", index=False)

    rev = []
    start = pd.Timestamp("2026-10-01T22:00:00Z")
    for d in range(21):
        for k in range(6):
            nota = int(rng.choice([1, 3, 4, 5], p=[0.15, 0.15, 0.4, 0.3]))
            rev.append(
                {
                    "participante": "P-00000",
                    "grupo": "experimental",
                    "respondido_em": (start + pd.Timedelta(days=d, minutes=k)).isoformat(),
                    "tipo_questao": ["multiple_choice", "short_answer", "true_false"][k % 3],
                    "nivel_bloom": ["remember", "understand", "apply", "analyze"][k % 4],
                    "dificuldade": 2 + k % 3,
                    "repeticao_mesmo_dia": False,
                    "pratica_livre": False,
                    "nota": nota,
                    "intervalo_depois": min(60, 1 + d),
                    "dias_atraso": int(rng.choice([0, 0, 0, 1])),
                    "recordacao_prevista": float(rng.uniform(0.6, 1.0)),
                }
            )
    for k in range(10):
        rev.append(
            {
                "participante": "P-PILOT",
                "grupo": "",
                "respondido_em": (start - pd.Timedelta(days=10, minutes=k)).isoformat(),
                "tipo_questao": "multiple_choice",
                "nivel_bloom": "create",
                "dificuldade": 5,
                "repeticao_mesmo_dia": False,
                "pratica_livre": False,
                "nota": 0,
                "intervalo_depois": 1,
                "dias_atraso": 9,
                "recordacao_prevista": 0.5,
            }
        )
    pd.DataFrame(rev).to_csv(folder / "revisoes.csv", index=False)

    ev = []
    for card in range(12):
        base = int(rng.integers(3, 6))
        for evaluator in ("P-AVAL1", "P-AVAL2"):
            ev.append(
                {
                    "avaliador": evaluator,
                    "cartao_id": f"c{card}",
                    "nivel_bloom": ["remember", "understand"][card % 2],
                    "fidelidade_automatica": float(rng.uniform(0.6, 1.0)),
                    "relevancia": base,
                    "fidelidade": min(5, base + (evaluator == "P-AVAL2")),
                    "clareza": base,
                    "adequacao_dificuldade": base,
                    "concorda_bloom": card % 3 != 0,
                }
            )
    pd.DataFrame(ev).to_csv(folder / "avaliacoes.csv", index=False)

    pd.DataFrame(
        [
            {"provedor": "anthropic", "modelo": "claude-x", "status": "succeeded", "solicitadas": 10, "criadas": 9, "rejeitadas": 1, "tokens_entrada": 4000, "tokens_saida": 3000, "latencia_ms": 12000},
            {"provedor": "anthropic", "modelo": "claude-x", "status": "succeeded", "solicitadas": 12, "criadas": 12, "rejeitadas": 0, "tokens_entrada": 5000, "tokens_saida": 3500, "latencia_ms": 15000},
        ]
    ).to_csv(folder / "geracoes.csv", index=False)


class StatsTests(unittest.TestCase):
    def test_paired_t_matches_scipy(self):
        pre = np.array([0.30, 0.42, 0.35, 0.28, 0.40, 0.33])
        post = pre + np.array([0.31, 0.29, 0.35, 0.33, 0.28, 0.36])
        r = analise.paired_test(pre, post)
        self.assertEqual(r.name, "t pareado")
        ref = stats.ttest_rel(post, pre)
        self.assertAlmostEqual(r.statistic, float(ref.statistic), places=6)
        self.assertAlmostEqual(r.p_value, float(ref.pvalue), places=9)
        d = post - pre
        self.assertAlmostEqual(r.effect, d.mean() / d.std(ddof=1), places=9)

    def test_paired_falls_back_to_wilcoxon_when_not_normal(self):
        pre = np.zeros(8)
        post = np.array([0.01, 0.01, 0.02, 0.01, 0.02, 0.01, 0.9, 0.95])
        r = analise.paired_test(pre, post)
        self.assertTrue(r.name.startswith("Wilcoxon"))
        self.assertAlmostEqual(r.effect, 1.0)

    def test_independent_welch_and_hedges_g(self):
        a = np.array([0.70, 0.75, 0.72, 0.80, 0.78])
        b = np.array([0.50, 0.55, 0.52, 0.49, 0.58])
        r = analise.independent_test(a, b)
        self.assertEqual(r.name, "t de Welch")
        ref = stats.ttest_ind(a, b, equal_var=False)
        self.assertAlmostEqual(r.p_value, float(ref.pvalue), places=9)
        self.assertGreater(r.effect, 2)

    def test_insufficient_sample(self):
        r = analise.independent_test(np.array([0.5]), np.array([0.4, 0.6]))
        self.assertIsNone(r.p_value)
        self.assertIn("insuficiente", r.note)

    def test_weighted_kappa(self):
        a = np.array([1, 2, 3, 4, 5, 3, 4])
        self.assertAlmostEqual(analise.quadratic_weighted_kappa(a, a), 1.0)
        b = np.array([2, 2, 3, 5, 5, 3, 3])
        k = analise.quadratic_weighted_kappa(a, b)
        self.assertTrue(0.5 < k < 1.0)

    def test_sus_adjective(self):
        self.assertEqual(analise.sus_adjective(90), "Excelente")
        self.assertEqual(analise.sus_adjective(68), "Razoável (OK)")
        self.assertEqual(analise.sus_adjective(30), "Péssimo")


class ReportTests(unittest.TestCase):
    def test_full_report_from_exports(self):
        with tempfile.TemporaryDirectory() as tmp:
            data = Path(tmp) / "dados"
            out = Path(tmp) / "saida"
            data.mkdir()
            write_synthetic_exports(data)
            report = analise.build_report(data, out)
            text = report.read_text(encoding="utf-8")
            for heading in ("## 1. Retenção", "## 2. Usabilidade", "## 3. Registros", "## 4. Qualidade", "## 5. Geração"):
                self.assertIn(heading, text)
            self.assertIn("ANCOVA", text)
            self.assertIn("kappa", text)
            self.assertIn("Escore de Brier", text)
            self.assertTrue((out / "graficos" / "retencao_pre_pos.png").exists())
            self.assertTrue((out / "graficos" / "intervalos.png").exists())
            wide = pd.read_csv(out / "retencao_por_participante.csv", encoding="utf-8-sig")
            self.assertEqual(len(wide), 8)
            self.assertAlmostEqual(float(wide["ganho"].iloc[0]), float(wide["post"].iloc[0] - wide["pre"].iloc[0]))
            # A conta de piloto (sem grupo) fica de fora dos logs e do SUS
            self.assertNotIn("P-PILOT", text)
            self.assertIn("fora do(s) grupo(s)", text)
            self.assertIn("de 1 participante(s)", text)

    def test_empty_folder_does_not_crash(self):
        with tempfile.TemporaryDirectory() as tmp:
            report = analise.build_report(Path(tmp), Path(tmp) / "saida")
            self.assertIn("nenhum teste de retenção", report.read_text(encoding="utf-8"))


if __name__ == "__main__":
    unittest.main()
