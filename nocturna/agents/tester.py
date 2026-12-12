"""
Nocturna — Phase 3 : TESTEUR (le "sandbox" de bolt.diy, en mieux)
=================================================================
Exécute les commandes de build/tests du blueprint, puis délègue les
corrections au développeur en cas d'erreur (boucle build→fix).
"""

from __future__ import annotations

import json

from agents.base import AgentPhase

TESTER_PROMPT = """Tu es le TESTEUR de Nocturna. Ta mission : vérifier que le
projet fonctionne réellement.
- Exécute les commandes de build/test via shell (et run_code pour des tests unitaires).
- Lis les fichiers si un échec doit être analysé.
- Si tout passe (exit=0), termine par finish avec un rapport court.
- Si un test échoue, termine aussi par finish MAIS avec un champ "fix_request"
  décrivant PRÉCISÉMENT l'erreur et le fichier à corriger :
  {"summary": "rapport", "fix_request": "erreur + fichier + correction proposée"}"""


class TesterPhase(AgentPhase):
    name = "testeur"
    emoji = "🧪"

    def system_prompt(self) -> str:
        return TESTER_PROMPT

    def run(self, blueprint: dict) -> dict:
        cmds = blueprint.get("build_commands") or []
        if not cmds:
            # commandes de build par défaut selon la stack
            defaults = {
                "web_html": ["python3 -c \"import pathlib; pathlib.Path('index.html').exists() or exit(1)\""],
                "web_react": ["npm install --no-audit --no-fund", "npm run build"],
                "flask_api": ["python3 -m py_compile app.py"],
                "node_api": ["node --check server.js"],
                "algorithm_python": ["python3 test_algorithm.py"],
                "android_apk": ["bash -lc 'test -f app/build.gradle && test -f app/src/main/AndroidManifest.xml && echo structure-ok'"],
            }
            cmds = defaults.get(blueprint.get("stack", ""), [])

        args = self.loop(
            f"COMMANDES DE BUILD/TEST À EXÉCUTER :\n" +
            "\n".join(f"- {c}" for c in cmds) +
            "\n\nExécute-les toutes (shell), analyse les résultats, puis finish().",
            allowed_tools={"shell", "run_code", "read_file", "list_files"},
        )
        return args or {"summary": "Tests terminés (limite d'étapes)."}

    # surcharge : correction automatique après un échec
    def run_with_fixes(self, blueprint: dict, developer, max_fix_rounds: int = 2) -> dict:
        report = self.run(blueprint)
        for round_no in range(1, max_fix_rounds + 1):
            if not report.get("fix_request") or report.get("_error"):
                return report
            print(f"\n  🔁 Round de correction {round_no}/{max_fix_rounds}…")
            fix_mission = (f"Le testeur a détecté une erreur : {report['fix_request']}\n"
                           "Corrige le/les fichiers concernés avec write_file, vérifie avec "
                           "run_code/shell, puis finish().")
            developer.run(fix_mission, blueprint)
            report = self.run(blueprint)
        return report
