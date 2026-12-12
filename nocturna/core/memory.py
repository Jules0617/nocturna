"""
Nocturna — Mémoire de projet & journal de session
==================================================
Chaque projet possède un blueprint (plan JSON) persisté, une liste de fichiers
écrits et des résultats de build/test — rejouables et auditables.
"""

from __future__ import annotations

import json
import os
from datetime import datetime
from pathlib import Path

_DEFAULT_WS = Path(__file__).resolve().parent.parent / "workspace"
# NOCTURNA_WORKSPACE permet de déplacer le workspace (Vercel → /tmp/…)
WORKSPACE = Path(os.environ.get("NOCTURNA_WORKSPACE") or _DEFAULT_WS)


class ProjectMemory:
    def __init__(self, project_name: str):
        self.name = project_name
        self.dir = WORKSPACE / project_name
        self.dir.mkdir(parents=True, exist_ok=True)
        self.blueprint: dict = {}
        self.files_written: list[str] = []
        self.build_results: list[dict] = []
        self.log_path = self.dir / "_nocturna_session.jsonl"

    # --- Blueprint ----------------------------------------------------------
    def save_blueprint(self, blueprint: dict):
        self.blueprint = blueprint
        (self.dir / "_blueprint.json").write_text(
            json.dumps(blueprint, indent=2, ensure_ascii=False), encoding="utf-8")

    def load_blueprint(self) -> dict:
        bp = self.dir / "_blueprint.json"
        if bp.exists():
            self.blueprint = json.loads(bp.read_text(encoding="utf-8"))
        return self.blueprint

    # --- Journal ------------------------------------------------------------
    def log(self, entry: dict):
        entry["ts"] = datetime.now().isoformat(timespec="seconds")
        with self.log_path.open("a", encoding="utf-8") as f:
            f.write(json.dumps(entry, ensure_ascii=False) + "\n")

    # --- Fichiers -----------------------------------------------------------
    def note_file(self, path: str):
        if path not in self.files_written:
            self.files_written.append(path)

    def tree(self) -> str:
        lines = []
        for p in sorted(self.dir.rglob("*")):
            if "_nocturna_session" in p.name or p.name == "_blueprint.json":
                continue
            rel = p.relative_to(self.dir)
            lines.append(("dir  " if p.is_dir() else "file ") + str(rel))
        return "\n".join(lines) or "(projet vide)"

    def safe_path(self, rel: str) -> Path:
        p = (self.dir / rel).resolve()
        if not str(p).startswith(str(self.dir.resolve())):
            raise ValueError(f"Chemin interdit (hors projet) : {rel}")
        return p
