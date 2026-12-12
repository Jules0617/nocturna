"""
Nocturna — Builders déterministes (technique bolt.diy)
======================================================
Avant que le LLM n'écrive le code métier, Nocturna "scaffold" un projet
COMPLET et exécutable à partir de templates. Cela garantit :
  - une base fonctionnelle immédiate (même si le LLM échoue),
  - une structure propre que l'agent améliore ensuite.

Builders : web_html, web_react, flask_api, node_api, algorithm_python,
           android_apk.
"""

from __future__ import annotations

import json
import shutil
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
TEMPLATES = ROOT / "templates"


def _scaffold(template: str, project, blueprint: dict) -> str:
    src = TEMPLATES / template
    if not src.exists():
        return f"Template introuvable : {template}"
    name = project.name
    subs = {
        "{{PROJECT_NAME}}": name,
        "{{TITLE}}": blueprint.get("title", name.replace("_", " ").title()),
        "{{DESCRIPTION}}": blueprint.get("description", "Projet généré par Nocturna"),
        "{{PACKAGE}}": blueprint.get("package", "com.nocturna.app"),
        "{{PACKAGE_PATH}}": blueprint.get("package", "com.nocturna.app").replace(".", "/"),
        "{{APP_NAME}}": blueprint.get("title", name.replace("_", " ").title()),
    }
    copied = 0
    for f in src.rglob("*"):
        if f.is_file():
            rel = f.relative_to(src)
            dest = project.safe_path(str(rel))
            dest.parent.mkdir(parents=True, exist_ok=True)
            text = f.read_text(encoding="utf-8")
            for k, v in subs.items():
                text = text.replace(k, v)
            dest.write_text(text, encoding="utf-8")
            copied += 1
    return f"OK — scaffold '{template}' copié ({copied} fichiers) dans {project.dir}"


def build_web_html(project, blueprint) -> str:
    return _scaffold("web_html", project, blueprint)


def build_web_react(project, blueprint) -> str:
    msg = _scaffold("web_react", project, blueprint)
    return msg + "\nNote: lancer `npm install` puis `npm run dev` (Node requis)."


def build_flask_api(project, blueprint) -> str:
    return _scaffold("flask_api", project, blueprint)


def build_node_api(project, blueprint) -> str:
    return _scaffold("node_api", project, blueprint)


def build_algorithm_python(project, blueprint) -> str:
    return _scaffold("algorithm_python", project, blueprint)


def build_android_apk(project, blueprint) -> str:
    msg = _scaffold("android_app", project, blueprint)
    pkg = blueprint.get("package", "com.nocturna.app")
    # déplace MainActivity.kt dans le dossier du package réel
    src = project.dir / "app/src/main/java/com/nocturna/app/MainActivity.kt"
    dest_dir = project.dir / f"app/src/main/java/{pkg.replace('.', '/')}"
    if src.exists():
        dest_dir.mkdir(parents=True, exist_ok=True)
        shutil.move(str(src), str(dest_dir / "MainActivity.kt"))
        for old in sorted((project.dir / "app/src/main/java/com").rglob("*"), reverse=True):
            if old.is_dir():
                try:
                    old.rmdir()
                except OSError:
                    pass
    return (msg + "\n"
            + f"Package : {pkg}\n"
            + "Pour générer l'APK : installer Android SDK puis `./gradlew assembleDebug` "
              "(ou ouvrir dans Android Studio). build.sh inclus.")


BUILDERS = {
    "web_html": build_web_html,
    "web_react": build_web_react,
    "flask_api": build_flask_api,
    "node_api": build_node_api,
    "algorithm_python": build_algorithm_python,
    "android_apk": build_android_apk,
}


def scaffold(stack: str, project, blueprint: dict) -> str:
    builder = BUILDERS.get(stack)
    if builder is None:
        return (f"Stack inconnue '{stack}'. Disponibles : "
                f"{json.dumps(sorted(BUILDERS))}")
    return builder(project, blueprint)
