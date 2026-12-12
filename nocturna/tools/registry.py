"""
Nocturna — Registre central des outils
======================================
Toutes les exécutions passent par le SANDBOX (environnement de test personnel
de l'agent) qui diagnostique les erreurs et journalise tout en SQLite.
"""

from __future__ import annotations

from core.sandbox import Sandbox, sandbox_suggestions


def execute_tool(action: str, args: dict, project=None) -> str:
    """Exécute une action. `project` = core.memory.ProjectMemory (peut être None)."""
    sandbox = Sandbox(project)
    try:
        if action == "web_search":
            return sandbox.web_search_logged(args["query"], int(args.get("max_results", 6)))
        if action == "web_fetch":
            return sandbox.web_fetch_logged(args["url"], int(args.get("max_chars", 12000)))
        if action == "scrape_site":          # outil dédié au clonage (open-lovable)
            from tools.web import scrape_structure
            from core.database import log_web_data
            raw = scrape_structure(args["url"])
            log_web_data(args["url"], "scrape", f"structure {args['url'][:80]}", raw[:2000])
            return raw
        if action == "run_code":
            return sandbox.execute_code(args["code"], args.get("language", "python"),
                                        int(args.get("timeout", 60)))
        if action == "shell":
            cwd = project.dir if project else None
            return sandbox.execute_shell(args["command"],
                                         int(args.get("timeout", 120)), cwd=cwd)
        if action == "db_query":
            from core.database import db_stats, project_history
            target = args.get("project")
            if target and project is None:
                pass
            target = target or (project.name if project else None)
            if target:
                return str(project_history(target))
            return str(db_stats())
        if action == "improvement_report":
            target = args.get("project") or (project.name if project else None)
            if not target:
                return "Erreur : précise un nom de projet."
            return sandbox_suggestions(type("P", (), {"name": target}))
        if action == "write_file":
            p = project.safe_path(args["path"])
            p.parent.mkdir(parents=True, exist_ok=True)
            p.write_text(args["content"], encoding="utf-8")
            project.note_file(args["path"])
            from core.database import note_file as db_note_file
            db_note_file(Sandbox(project)._pid, args["path"])
            return f"OK — fichier écrit : {args['path']} ({len(args['content'])} caractères)"
        if action == "read_file":
            p = project.safe_path(args["path"])
            return p.read_text(encoding="utf-8")[:10000] or "(vide)"
        if action == "list_files":
            base = args.get("path", ".")
            p = project.safe_path(base) if project and base != "." else (
                project.dir if project else None)
            if p is None:
                import os
                return "\n".join(sorted(os.listdir(".")))
            lines = []
            for item in sorted(p.rglob("*")):
                if "_nocturna_session" in item.name:
                    continue
                rel = item.relative_to(project.dir) if project else item
                lines.append(("dir  " if item.is_dir() else "file ") + str(rel))
                if len(lines) >= 200:
                    break
            return "\n".join(lines) or "(vide)"
        if action == "plan_update":
            if project is None:
                return "Erreur : pas de projet actif pour plan_update."
            project.save_blueprint(args.get("blueprint", {}))
            from core.database import upsert_project
            bp = args.get("blueprint", {})
            upsert_project(project.name, bp.get("stack", ""), bp)
            return "OK — blueprint mis à jour."
    except KeyError as err:
        return f"Argument manquant pour {action} : {err}"
    except Exception as err:  # noqa: BLE001
        return f"Erreur outil {action} : {err}"
    return f"Outil inconnu : {action}"
