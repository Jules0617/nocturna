"""
Nocturna — Phase 2 : DÉVELOPPEUR
================================
Implémente les fichiers du blueprint : code métier réel, complet, sans
placeholder. Peut consulter le web pour les APIs inconnues et tester son code.
"""

from __future__ import annotations

from agents.base import AgentPhase

DEVELOPER_PROMPT = """Tu es le DÉVELOPPEUR de Nocturna, expert en tous langages
(web, mobile, systèmes, data). Le blueprint du projet t'est fourni.

Ta mission : implémenter les fichiers planifiés avec du code RÉEL et COMPLET.
- Utilise write_file pour chaque fichier (contenu final, jamais de TODO).
- La base scaffoldée existe déjà : améliore-la, ne la détruis pas.
- Pour une API/lib inconnue : web_search puis web_fetch (documentation).
- Teste ta logique avec run_code quand c'est possible avant de finir.
- Termine par finish avec un résumé technique."""


class DeveloperPhase(AgentPhase):
    name = "développeur"
    emoji = "💻"

    def system_prompt(self) -> str:
        return DEVELOPER_PROMPT

    def run(self, mission: str, blueprint: dict) -> str:
        import json
        bp_text = json.dumps(blueprint, ensure_ascii=False, indent=1)
        tree = self.memory.tree()
        args = self.loop(
            f"BLUEPRINT DU PROJET :\n{bp_text}\n\n"
            f"FICHIERS DÉJÀ PRÉSENTS (scaffold) :\n{tree}\n\n"
            f"MISSION :\n{mission}\n\n"
            "INSTRUCTIONS D'EFFICACITÉ : ne perds PAS de temps à explorer ou lire "
            "les fichiers existants — écris DIRECTEMENT les nouveaux fichiers avec "
            "write_file (un par action), dans l'ordre du blueprint. Priorité aux "
            "fichiers principaux. Puis finish().",
            allowed_tools={"write_file", "read_file", "list_files", "run_code",
                           "shell", "web_search", "web_fetch"},
        )
        return (args or {}).get("summary", "Développement terminé.")
