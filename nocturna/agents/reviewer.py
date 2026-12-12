"""
Nocturna — Phase 4 : RELECTEUR
==============================
Revue finale : cohérence du code, sécurité de base, rapport de livraison.
"""

from __future__ import annotations

import json

from agents.base import AgentPhase

REVIEWER_PROMPT = """Tu es le RELECTEUR de Nocturna. Inspecte le projet final :
- list_files puis read_file sur les fichiers clés (max 3-4 fichiers).
- Vérifie : complétude, absence de TODO/placeholder, sécurité de base
  (pas de secrets en dur, validation des entrées d'API).
- Termine par finish avec un RAPPORT DE LIVRAISON structuré :
  ce qui a été produit, l'arborescence, comment le lancer, points d'amélioration."""


class ReviewerPhase(AgentPhase):
    name = "relecteur"
    emoji = "🔍"

    def system_prompt(self) -> str:
        return REVIEWER_PROMPT

    def run(self, blueprint: dict, test_report: dict) -> str:
        args = self.loop(
            f"BLUEPRINT :\n{json.dumps(blueprint, ensure_ascii=False)[:1500]}\n\n"
            f"RAPPORT DE TESTS :\n{json.dumps(test_report, ensure_ascii=False)[:1000]}\n\n"
            "Fais la revue finale puis finish().",
            allowed_tools={"list_files", "read_file"},
        )
        return (args or {}).get("summary", "Revue terminée.")
