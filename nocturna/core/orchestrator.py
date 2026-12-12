"""
Nocturna — Orchestrateur (pipeline complet type Bolt/Lovable)
=============================================================
  MISSION
    └─> 📐 Architecte   : plan (blueprint JSON) + collecte web si besoin
    └─> 🏗️  Scaffolder   : base de projet exécutable générée depuis les templates
    └─> 💻 Développeur   : implémentation du code métier (tous langages)
    └─> 🧪 Testeur       : build + tests, boucle de correction automatique
    └─> 🔍 Relecteur     : rapport de livraison
"""

from __future__ import annotations

from agents.architect import ArchitectPhase
from agents.developer import DeveloperPhase
from agents.reviewer import ReviewerPhase
from agents.tester import TesterPhase
from builders.scaffold import scaffold
from core.memory import ProjectMemory


class Orchestrator:
    def __init__(self, llm, max_steps_per_phase: int = 8, verbose: bool = True,
                 skip_review: bool = False):
        self.llm = llm
        self.max_steps = max_steps_per_phase
        self.verbose = verbose
        self.skip_review = skip_review

    def run(self, mission: str, project_name: str | None = None,
            stack_hint: str | None = None, max_fix_rounds: int = 2) -> dict:
        project_name = project_name or self._slug(mission)[:40] or "projet_nocturna"
        memory = ProjectMemory(project_name)

        # ---- Traçabilité en base de données ---------------------------------
        from core.database import finish_mission, start_mission, upsert_project
        pid = upsert_project(project_name, stack_hint or "", None)
        mission_id = start_mission(pid, mission)

        if self.verbose:
            print(f"\n🌙 NOCTURNA — projet « {project_name} » (backend {self.llm.name})")
            print("═" * 62)

        # ---- Phase 1 : architecte ------------------------------------------
        architect = ArchitectPhase(self.llm, memory, self.max_steps, self.verbose)
        blueprint = architect.run(mission)
        if stack_hint:
            blueprint["stack"] = stack_hint
            memory.save_blueprint(blueprint)

        # ---- Phase 2 : scaffold déterministe --------------------------------
        print("\n🏗️  SCAFFOLD — génération de la base exécutable")
        result = scaffold(blueprint.get("stack", "web_html"), memory, blueprint)
        print(f"   {result.splitlines()[0]}")
        memory.log({"phase": "scaffold", "result": result[:200]})

        # ---- Phase 3 : développeur ------------------------------------------
        print("\n💻 DÉVELOPPEMENT")
        developer = DeveloperPhase(self.llm, memory, self.max_steps, self.verbose)
        dev_summary = developer.run(mission, blueprint)

        # ---- Phase 4 : testeur + boucle de corrections ------------------------
        print("\n🧪 TESTS & CORRECTIONS")
        tester = TesterPhase(self.llm, memory, self.max_steps, self.verbose)
        test_report = tester.run_with_fixes(blueprint, developer, max_fix_rounds)

        # ---- Phase 5 : relecteur ---------------------------------------------
        review = ""
        if not self.skip_review:
            print("\n🔍 REVUE FINALE")
            reviewer = ReviewerPhase(self.llm, memory, max_steps=5, verbose=self.verbose)
            review = reviewer.run(blueprint, test_report)

        report = {
            "project": project_name,
            "stack": blueprint.get("stack"),
            "dev_summary": dev_summary,
            "test_report": test_report,
            "review": review,
            "path": str(memory.dir),
        }
        memory.log({"phase": "done", "report": {k: str(v)[:300] for k, v in report.items()}})

        # ---- Clôture de la mission en base -----------------------------------
        status = "done" if not test_report.get("fix_request") else "done_with_warnings"
        finish_mission(mission_id,
                       f"[{blueprint.get('stack')}] {str(test_report.get('summary', ''))[:300]}"
                       f" | dev: {str(dev_summary)[:200]}", status)

        return report

    @staticmethod
    def _slug(text: str) -> str:
        import re
        slug = re.sub(r"[^a-zA-Z0-9]+", "_", text.lower()).strip("_")
        return slug or "projet_nocturna"
