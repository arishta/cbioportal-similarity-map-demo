#!/usr/bin/env python3
"""
Generate fake study-wise 2D coordinates for the deck.gl demo.
Points are grouped by cancer type (spatial blob per type); subtype is extra metadata for tooltips.
"""

from __future__ import annotations

import argparse
import json
import random
from pathlib import Path

# Primary filter dimension: cancer type (TCGA-style labels, demo only).
BRCA_CANCER_TYPES = [
    "Breast Invasive Ductal Carcinoma",
    "Breast Invasive Lobular Carcinoma",
    "Breast Mixed Mucinous Carcinoma",
    "Breast Metaplastic Carcinoma",
    "Breast Medullary Carcinoma",
    "Breast Papillary Carcinoma",
    "Breast Tubular Carcinoma",
    "Breast Adenoid Cystic Carcinoma",
    "Breast Apocrine Carcinoma",
    "Breast Secretory Carcinoma",
]

LUNG_CANCER_TYPES = [
    "Lung Adenocarcinoma",
    "Lung Squamous Cell Carcinoma",
    "Lung Large Cell Carcinoma",
    "Lung Adenosquamous Carcinoma",
    "Pleural Mesothelioma",
    "Lung Sarcomatoid Carcinoma",
    "Lung Neuroendocrine Tumor",
    "Lung Carcinoid",
    "Lung Mucoepidermoid Carcinoma",
    "Lung Acinar Adenocarcinoma",
]

# Secondary annotation (tooltip / future coloring), not the sidebar filter key.
BRCA_SUBTYPES = ["Luminal A", "Luminal B", "Basal-like", "HER2-enriched", "Normal-like"]
LUNG_SUBTYPES = [
    "Proximal inflammatory",
    "Proximal proliferative",
    "TRU",
    "PI3K enriched",
    "Oxidative stress",
]


def _type_centers(rng: random.Random, n_types: int, spread: float) -> list[tuple[float, float]]:
    return [(rng.uniform(-spread, spread), rng.uniform(-spread, spread)) for _ in range(n_types)]


def generate_study(study_id: str, title: str, n_samples: int, seed: int) -> dict:
    rng = random.Random(seed)
    is_lung = "lung" in study_id.lower()
    cancer_types = list(LUNG_CANCER_TYPES if is_lung else BRCA_CANCER_TYPES)
    subtypes_pool = LUNG_SUBTYPES if is_lung else BRCA_SUBTYPES

    n_types = rng.randint(6, min(10, len(cancer_types)))
    rng.shuffle(cancer_types)
    active_types = cancer_types[:n_types]
    centers = _type_centers(rng, n_types, spread=8.0)

    id_width = max(4, len(str(n_samples)))
    points = []
    for i in range(n_samples):
        k = rng.randrange(n_types)
        cx, cy = centers[k]
        sid = f"SYN-{study_id.upper().replace('_', '-')}-{i + 1:0{id_width}d}"
        points.append(
            {
                "id": sid,
                "x": round(cx + rng.gauss(0, 1.1), 4),
                "y": round(cy + rng.gauss(0, 1.1), 4),
                "attrs": {
                    "type_id": f"ct{k}",
                    "cancer_type": active_types[k],
                    "subtype": rng.choice(subtypes_pool),
                },
            }
        )

    return {
        "studyId": study_id,
        "title": title,
        "embedding": "umap",
        "description": "Simulated coordinates for demo only.",
        "points": points,
    }


def main() -> None:
    parser = argparse.ArgumentParser(description="Generate fake study embedding JSON files.")
    parser.add_argument(
        "-o",
        "--out-dir",
        type=Path,
        default=Path(__file__).resolve().parent / "public" / "data",
        help="Output directory (default: public/data for Vite)",
    )
    parser.add_argument("-n", "--samples", type=int, default=10000, help="Samples per study")
    parser.add_argument("--seed", type=int, default=42, help="Base RNG seed")
    args = parser.parse_args()

    args.out_dir.mkdir(parents=True, exist_ok=True)

    specs = [
        ("brca", "Breast invasive carcinoma (simulated)", 1),
        ("lung", "Lung adenocarcinoma (simulated)", 2),
    ]

    for study_key, title, seed_off in specs:
        study_id = f"{study_key}_tcga_pub"
        data = generate_study(study_id, title, args.samples, args.seed + seed_off)
        path = args.out_dir / f"study_{study_key}_umap.json"
        path.write_text(json.dumps(data, indent=2) + "\n", encoding="utf-8")
        print(f"Wrote {path}")


if __name__ == "__main__":
    main()
