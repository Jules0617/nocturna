"""
Nocturna — Phase 1 : ARCHITECTE
===============================
Analyse la mission, cherche des infos si nécessaire (web) et produit un
BLUEPRINT JSON : stack, description, liste planifiée de fichiers, features.
(Équivalent du "planner" des agents bolt.diy / open-lovable.)
"""

from __future__ import annotations

import json

from agents.base import AgentPhase

ARCHITECT_PROMPT = """Tu es l'ARCHITECTE de Nocturna, agent IA de développement.
Ta mission : analyser la demande de l'utilisateur et produire un PLAN technique.

Si la mission porte sur un site existant (clonage), commence par scrape_site ou
web_fetch pour collecter sa structure réelle avant de planifier.

Tu DOIS terminer par un appel plan_update avec ce blueprint :
{
  "title": "nom court",
  "description": "résumé d'une ligne",
  "stack": "une valeur parmi: web_html, web_react, flask_api, node_api, algorithm_python, android_apk",
  "package": "com.exemple.app (uniquement pour android_apk)",
  "features": ["fonctionnalité 1", "…"],
  "files": [
    {"path": "chemin/relatif", "purpose": "à quoi sert ce fichier"}
  ],
  "build_commands": ["commande de build/test, ex: 'npm run build', 'python -m pytest -q'"]
}

Règles : le stack doit correspondre au besoin (site vitrine/simple → web_html,
app interactive → web_react, API backend → flask_api/node_api, APK → android_apk,
algorithme → algorithm_python). Liste 3 à 12 fichiers pertinents, structurés."""


class ArchitectPhase(AgentPhase):
    name = "architecte"
    emoji = "📐"

    def system_prompt(self) -> str:
        return ARCHITECT_PROMPT

    def run(self, mission: str) -> dict:
        args = self.loop(
            f"MISSION UTILISATEUR :\n{mission}\n\nProduis le blueprint (plan_update).",
            allowed_tools={"web_search", "web_fetch", "scrape_site", "list_files",
                           "read_file", "plan_update"},
            stop_action="plan_update",
        )
        if args and not args.get("_error"):
            bp = args.get("blueprint") if isinstance(args.get("blueprint"), dict) else args
            bp.setdefault("stack", "web_html")
            self.memory.save_blueprint(bp)
            self._print(f"  📐 Blueprint : stack={bp.get('stack')} — "
                        f"{len(bp.get('files', []))} fichiers planifiés")
            return bp
        # fallback : blueprint minimal
        fallback = {"title": self.memory.name, "description": mission[:120],
                    "stack": "web_html", "features": [], "files": [],
                    "build_commands": []}
        self.memory.save_blueprint(fallback)
        return fallback
