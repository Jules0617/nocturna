#!/usr/bin/env python3
"""
╔══════════════════════════════════════════════════════════════════════╗
║  🌙 NOCTURNA v2 — Agent IA de développement autonome                 ║
║                                                                      ║
║  Ce que Bolt.new et Lovable font, Nocturna le fait aussi :           ║
║   • Sites web complets (HTML/CSS/JS, React/Vite)                     ║
║   • Algorithmes avec tests unitaires et benchmarks                   ║
║   • Applications Android (APK — projet Gradle/Kotlin complet)        ║
║   • APIs backend (Flask, Node.js)                                    ║
║   • Clonage de sites existants (technique open-lovable)              ║
║                                                                      ║
║  Pipeline : 📐 Architecte → 🏗️ Scaffold → 💻 Développeur →            ║
║             🧪 Testeur (+ corrections auto) → 🔍 Relecteur            ║
║                                                                      ║
║  Commandes :                                                         ║
║    python3 nocturna.py build "site e-commerce pour librairie"        ║
║    python3 nocturna.py clone https://example.com                     ║
║    python3 nocturna.py algo "quicksort en Java avec tests"           ║
║    python3 nocturna.py apk "app todo liste" --package com.n.todo     ║
║    python3 nocturna.py run "mission libre"                           ║
║    python3 nocturna.py chat                                          ║
╚══════════════════════════════════════════════════════════════════════╝
"""

from __future__ import annotations

import argparse
import logging
import sys

# Silence le bruit "Unclosed connector" d'aiohttp (providers g4f asynchrones)
logging.getLogger("asyncio").setLevel(logging.CRITICAL)
logging.getLogger("aiohttp").setLevel(logging.CRITICAL)

from core.llm import build_backend
from core.memory import WORKSPACE, ProjectMemory
from core.orchestrator import Orchestrator
from builders.scaffold import scaffold


def _orch(args) -> Orchestrator:
    llm = build_backend(args)
    return Orchestrator(llm, max_steps_per_phase=args.max_steps,
                        verbose=not args.quiet, skip_review=args.no_review)


def cmd_build(args):
    """Construit une application complète (site, API, algo…)."""
    report = _orch(args).run(args.mission, project_name=args.name,
                             stack_hint=args.stack, max_fix_rounds=args.fix_rounds)
    _print_report(report)


def cmd_clone(args):
    """Clone un site existant (technique open-lovable : scrape → génération)."""
    mission = (f"Clone le site {args.url} : scrape sa structure réelle "
               f"(outil scrape_site), analyse son contenu/design, puis recrée une "
               f"version moderne {'React' if args.react else 'HTML/CSS/JS'} "
               f"avec son contenu et sa navigation.")
    report = _orch(args).run(mission, project_name=args.name or "clone_site",
                             stack_hint="web_react" if args.react else "web_html",
                             max_fix_rounds=args.fix_rounds)
    _print_report(report)


def cmd_algo(args):
    """Construit un algorithme avec tests et benchmark."""
    mission = (f"Implémente cet algorithme : {args.mission}. "
               "Écris l'implémentation complète dans algorithm.py (ou un nouveau fichier "
               "selon le langage demandé), ajoute des tests unitaires et un petit "
               "benchmark de complexité, exécute les tests.")
    report = _orch(args).run(mission, project_name=args.name or "algorithme",
                             stack_hint="algorithm_python", max_fix_rounds=args.fix_rounds)
    _print_report(report)


def cmd_apk(args):
    """Génère une application Android native (projet Gradle → APK)."""
    mission = (f"Crée une application Android native : {args.mission}. "
               f"Package : {args.package}. Personnalise MainActivity.kt, le layout XML "
               "et ajoute les fonctionnalités demandées (code Kotlin complet).")
    report = _orch(args).run(mission, project_name=args.name or "app_android",
                             stack_hint="android_apk", max_fix_rounds=args.fix_rounds)
    _print_report(report)


def cmd_run(args):
    """Mission libre — pipeline complet sans contrainte de stack."""
    report = _orch(args).run(args.mission, project_name=args.name,
                             stack_hint=args.stack, max_fix_rounds=args.fix_rounds)
    _print_report(report)


def cmd_scaffold(args):
    """Génère la base d'un projet SANS LLM (instantané, hors-ligne)."""
    memory = ProjectMemory(args.name or "projet_nocturna")
    mission_text = " ".join(args.mission) if isinstance(args.mission, list) else (args.mission or "")
    blueprint = {"title": args.name or "Projet", "stack": args.stack,
                 "description": mission_text or "Projet Nocturna",
                 "package": args.package or "com.nocturna.app"}
    print(scaffold(args.stack, memory, blueprint))
    print(f"\n📁 Projet prêt dans : {memory.dir}")


def cmd_chat(args):
    """Mode interactif : mission par mission, avec historique projet."""
    llm = build_backend(args)
    memory = ProjectMemory("chat_nocturna")
    orch = Orchestrator(llm, max_steps_per_phase=args.max_steps,
                        verbose=not args.quiet, skip_review=args.no_review)
    print("🌙 NOCTURNA interactif — 'exit' pour quitter.")
    while True:
        try:
            mission = input("\n🧑 toi > ").strip()
        except (EOFError, KeyboardInterrupt):
            break
        if mission.lower() in ("exit", "quit", "q") or not mission:
            continue
        report = orch.run(mission, project_name=args.name)
        _print_report(report)


def cmd_db(args):
    """Statistiques et historique de la base de données interne de Nocturna."""
    from core.database import db_stats, improvement_report, project_history
    if args.project:
        if args.improve:
            print(improvement_report(args.project))
        else:
            import json
            print(json.dumps(project_history(args.project), indent=1, ensure_ascii=False))
    else:
        import json
        print(json.dumps(db_stats(), indent=1, ensure_ascii=False))


def _print_report(report: dict):
    print("\n" + "═" * 62)
    print("🌙 RAPPORT DE LIVRAISON — NOCTURNA")
    print("═" * 62)
    print(f"📁 Projet   : {report['project']}  [{report.get('stack')}]")
    print(f"📍 Chemin   : {report['path']}")
    print(f"\n💻 Développement :\n{report.get('dev_summary', '')[:800]}")
    tr = report.get("test_report", {})
    print(f"\n🧪 Tests    : {str(tr.get('summary', ''))[:600]}")
    if tr.get("fix_request"):
        print(f"⚠️  À corriger : {str(tr['fix_request'])[:400]}")
    if report.get("review"):
        print(f"\n🔍 Revue    :\n{str(report['review'])[:800]}")
    print("═" * 62)


# ---------------------------------------------------------------------------
def main():
    parser = argparse.ArgumentParser(description="Nocturna — agent IA de développement")
    sub = parser.add_subparsers(dest="command", required=True)

    def common(p):
        p.add_argument("--backend", choices=["g4f", "openrouter", "compat"], default="g4f")
        p.add_argument("--model", default=None)
        p.add_argument("--base-url", default=None)
        p.add_argument("--api-key", default=None)
        p.add_argument("--max-steps", type=int, default=8, help="Étapes max par phase")
        p.add_argument("--fix-rounds", type=int, default=2, help="Rounds de correction auto")
        p.add_argument("--stack", default=None, help="Forcer la stack "
                       "(web_html, web_react, flask_api, node_api, algorithm_python, android_apk)")
        p.add_argument("--name", default=None, help="Nom du projet")
        p.add_argument("--no-review", action="store_true", help="Passer la phase de revue")
        p.add_argument("--quiet", action="store_true")

    p = sub.add_parser("build", help="Construire une app complète")
    p.add_argument("mission"); common(p); p.set_defaults(func=cmd_build)

    p = sub.add_parser("clone", help="Cloner un site web existant")
    p.add_argument("url"); p.add_argument("--react", action="store_true",
                                        help="Générer en React au lieu de HTML/CSS/JS")
    common(p); p.set_defaults(func=cmd_clone)

    p = sub.add_parser("algo", help="Coder un algorithme avec tests")
    p.add_argument("mission"); common(p); p.set_defaults(func=cmd_algo)

    p = sub.add_parser("apk", help="Générer une app Android (APK)")
    p.add_argument("mission"); p.add_argument("--package", default="com.nocturna.app")
    common(p); p.set_defaults(func=cmd_apk)

    p = sub.add_parser("run", help="Mission libre (pipeline complet)")
    p.add_argument("mission"); common(p); p.set_defaults(func=cmd_run)

    p = sub.add_parser("scaffold", help="Base de projet instantanée (sans LLM)")
    p.add_argument("stack", choices=["web_html", "web_react", "flask_api",
                                     "node_api", "algorithm_python", "android_apk"])
    p.add_argument("mission", nargs="*", default=[])
    p.add_argument("--name", default=None); p.add_argument("--package", default=None)
    p.set_defaults(func=cmd_scaffold)

    p = sub.add_parser("chat", help="Mode interactif multi-projets")
    common(p); p.set_defaults(func=cmd_chat)

    p = sub.add_parser("db", help="Base de données interne : stats, historique, améliorations")
    p.add_argument("--project", default=None, help="Nom de projet précis")
    p.add_argument("--improve", action="store_true",
                   help="Rapport 'quoi améliorer' pour ce projet")
    p.set_defaults(func=cmd_db)

    args = parser.parse_args()
    print(f"📁 workspace : {WORKSPACE}")
    try:
        args.func(args)
    except RuntimeError as err:
        print(f"❌ {err}")
        sys.exit(1)


if __name__ == "__main__":
    main()
