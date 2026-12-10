"""Recalcula as métricas da avaliação Base vs. Tuned a partir de avaliacao_btax_50.csv.

Reproduz exatamente a célula [8] do notebook (mesmas palavras-chave, mesmo score composto),
mas usando só a biblioteca padrão — não precisa de GPU, Colab nem pandas.

Uso:
    python3 fine-tuning/recalcular_metricas.py            # imprime o resumo
    python3 fine-tuning/recalcular_metricas.py --conferir # compara com metricas_btax_50.csv
    python3 fine-tuning/recalcular_metricas.py --arquivo fine-tuning/avaliacao_btax_50_ollama.csv
        # mesma fórmula sobre outro CSV no mesmo formato (ex.: respostas do modelo servido no Ollama)
"""

import csv
import difflib
import re
import sys
from pathlib import Path
from statistics import mean

PASTA = Path(__file__).resolve().parent

KEYWORDS_BY_CAT = {
    "informativo": [
        "dashboard", "de/para", "markup", "fornecedor", "rentabilize",
        "classificação", "importação", "bruto", "líquido", "reforma",
        "ibs", "cbs", "oficial", "tela", "visão", "indicador",
    ],
    "dados": [
        "parâmetro", "parametriza", "regime", "ramo", "anexo",
        "simples nacional", "importa", "filtro", "competência",
        "cnpj", "filial", "vaz", "ncm", "mud", "varia",
    ],
    "guia": [
        "passo", "primeiro", "segundo", "terceiro", "acesse", "selecione",
        "confira", "verif", "filtre", "import", "abra", "revise", "próximo",
    ],
}


def normalize_text(txt: str) -> str:
    return re.sub(r"\s+", " ", str(txt).lower()).strip()


def keyword_coverage(answer: str, categoria: str) -> float:
    text = normalize_text(answer)
    keys = KEYWORDS_BY_CAT.get(categoria, [])
    if not keys:
        return 0.0
    return sum(1 for k in keys if k in text) / len(keys)


def length_similarity(answer: str, expected: str) -> float:
    len_a = max(len(str(answer).strip()), 1)
    len_e = max(len(str(expected).strip()), 1)
    return min(len_a, len_e) / max(len_a, len_e)


def calcular(linhas):
    metricas = []
    for r in linhas:
        cat = r["categoria"]
        cov_b = keyword_coverage(r["resposta_base"], cat)
        cov_t = keyword_coverage(r["resposta_tuned"], cat)
        sim_b = length_similarity(r["resposta_base"], r["resposta_esperada"])
        sim_t = length_similarity(r["resposta_tuned"], r["resposta_esperada"])
        score_b = (0.6 * cov_b + 0.4 * sim_b) * 100
        score_t = (0.6 * cov_t + 0.4 * sim_t) * 100
        metricas.append({
            "id": r["id"],
            "categoria": cat,
            "cov_base": cov_b,
            "cov_tuned": cov_t,
            "len_base_chars": len(str(r["resposta_base"])),
            "len_tuned_chars": len(str(r["resposta_tuned"])),
            "len_exp_chars": len(str(r["resposta_esperada"])),
            "score_base": score_b,
            "score_tuned": score_t,
            "delta_score": score_t - score_b,
        })
    return metricas


def main() -> int:
    arquivo = PASTA / "avaliacao_btax_50.csv"
    if "--arquivo" in sys.argv:
        arquivo = Path(sys.argv[sys.argv.index("--arquivo") + 1])
    print(f"Arquivo: {arquivo.name}")
    with open(arquivo, encoding="utf-8") as f:
        linhas = list(csv.DictReader(f))
    m = calcular(linhas)

    print(f"Exemplos: {len(m)}")
    print(f"Score médio       base={mean(x['score_base'] for x in m):.2f}  tuned={mean(x['score_tuned'] for x in m):.2f}")
    print(f"Cobertura média   base={mean(x['cov_base'] for x in m) * 100:.2f}%  tuned={mean(x['cov_tuned'] for x in m) * 100:.2f}%")
    print(f"Tamanho médio     base={mean(x['len_base_chars'] for x in m):.1f}  tuned={mean(x['len_tuned_chars'] for x in m):.1f}")
    print(f"Tuned > base      {sum(x['delta_score'] > 0 for x in m) / len(m) * 100:.2f}%")
    for cat in sorted({x["categoria"] for x in m}):
        g = [x for x in m if x["categoria"] == cat]
        print(f"  {cat:<12} base={mean(x['score_base'] for x in g):.2f}  tuned={mean(x['score_tuned'] for x in g):.2f}  "
              f"delta={mean(x['delta_score'] for x in g):+.2f}")
    sem_ganho = [x["id"] for x in m if x["delta_score"] <= 0]
    print(f"Sem ganho (delta <= 0): {', '.join(sem_ganho)}")

    # Paridade com a D4: presente quando o CSV traz a resposta avaliada na D4 (resposta_tuned_d4).
    if linhas and "resposta_tuned_d4" in linhas[0]:
        sims = [difflib.SequenceMatcher(None, r["resposta_tuned"], r["resposta_tuned_d4"]).ratio() for r in linhas]
        identicas = sum(r["resposta_tuned"] == r["resposta_tuned_d4"] for r in linhas)
        print(f"Paridade com a D4  similaridade média={mean(sims):.2f}  idênticas={identicas}/{len(linhas)}")

    if "--conferir" in sys.argv:
        with open(PASTA / "metricas_btax_50.csv", encoding="utf-8") as f:
            oficial = {r["id"]: r for r in csv.DictReader(f)}
        divergentes = [
            x["id"] for x in m
            if abs(float(oficial[x["id"]]["score_tuned"]) - x["score_tuned"]) > 1e-6
            or abs(float(oficial[x["id"]]["score_base"]) - x["score_base"]) > 1e-6
        ]
        if divergentes:
            print(f"DIVERGENTE de metricas_btax_50.csv: {divergentes}")
            return 1
        print("Confere com metricas_btax_50.csv (50/50 ids).")
    return 0


if __name__ == "__main__":
    sys.exit(main())
