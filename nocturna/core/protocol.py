"""
Nocturna — Protocole d'actions (inspiré du parser d'artifacts de bolt.diy)
==========================================================================
Les LLM gratuits ne supportent pas toujours le function-calling natif :
le protocole est donc textuel (JSON), avec extraction robuste et validation.
"""

from __future__ import annotations

import json
import re

# --- Schéma des outils exposés au LLM ---------------------------------------
ACTION_SCHEMAS = [
    {"action": "write_file", "args": {"path": "str", "content": "str"},
     "desc": "Écrire/créer un fichier du projet."},
    {"action": "read_file", "args": {"path": "str"}, "desc": "Lire un fichier."},
    {"action": "list_files", "args": {"path": "str (défaut '.')"}, "desc": "Lister les fichiers."},
    {"action": "run_code", "args": {"code": "str", "language": "str", "timeout": "int"},
     "desc": "Exécuter du code : python, javascript, typescript, bash, c, cpp, java, go, rust, ruby."},
    {"action": "shell", "args": {"command": "str", "timeout": "int"},
     "desc": "Commande shell : npm install/build, gradle, pip, javac, gcc, pytest…"},
    {"action": "web_search", "args": {"query": "str", "max_results": "int"},
     "desc": "Rechercher une info (syntaxe, lib, API, données)."},
    {"action": "web_fetch", "args": {"url": "str", "max_chars": "int"},
     "desc": "Naviguer/scraping un site pour collecter des données."},
    {"action": "scrape_site", "args": {"url": "str"},
     "desc": "Extraire la STRUCTURE d'un site (nav, sections, couleurs) pour le recréer."},
    {"action": "db_query", "args": {"project": "str (optionnel)"},
     "desc": "Interroger ta base de données interne (historique, exécutions, insights)."},
    {"action": "improvement_report", "args": {"project": "str"},
     "desc": "Rapport 'quoi améliorer' construit depuis tes tests historiques."},
    {"action": "plan_update", "args": {"blueprint": "object"},
     "desc": "Mettre à jour le plan du projet (liste de fichiers, stack)."},
    {"action": "finish", "args": {"summary": "str"}, "desc": "Terminer avec un résumé."},
]


def protocol_instructions() -> str:
    return (
        "PROTOCOLE — à chaque tour, réponds UNIQUEMENT avec un JSON valide "
        "(aucun texte hors JSON, pas de markdown) :\n"
        '{"thought": "raisonnement bref", "action": "<nom>", "args": {...}}\n\n'
        "ACTIONS DISPONIBLES :\n"
        + json.dumps(ACTION_SCHEMAS, indent=1, ensure_ascii=False)
        + "\n\nRÈGLES :\n"
        "- Un seul outil par tour ; l'observation te sera renvoyée ensuite.\n"
        "- Échappe correctement les sauts de ligne du code en JSON (\\n).\n"
        "- Écris des fichiers COMPLETS, jamais de placeholders TODO.\n"
        "- Teste toujours ton code (run_code/shell) avant de terminer."
    )


def extract_action(text: str) -> dict | None:
    """Extrait le premier objet JSON valide (robuste aux réponses bruitées)."""
    text = text.strip()
    m = re.search(r"```(?:json)?\s*(.*?)```", text, re.DOTALL)
    if m:
        text = m.group(1).strip()
    try:
        return json.loads(text)
    except json.JSONDecodeError:
        pass
    depth, start, in_str, escape = 0, None, False, False
    for i, ch in enumerate(text):
        if in_str:
            if escape:
                escape = False
            elif ch == "\\":
                escape = True
            elif ch == '"':
                in_str = False
            continue
        if ch == '"':
            in_str = True
        elif ch == "{":
            if depth == 0:
                start = i
            depth += 1
        elif ch == "}":
            depth -= 1
            if depth == 0 and start is not None:
                try:
                    return json.loads(text[start: i + 1])
                except json.JSONDecodeError:
                    start = None
    return None


VALID_ACTIONS = {s["action"] for s in ACTION_SCHEMAS}


def validate_action(act: dict) -> tuple[str, dict] | tuple[None, None]:
    if not isinstance(act, dict):
        return None, None
    action = act.get("action")
    if action not in VALID_ACTIONS:
        return None, None
    args = act.get("args") or {}
    if not isinstance(args, dict):
        args = {}
    return action, args
