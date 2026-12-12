"""
Nocturna — Base de données persistante (SQLite)
===============================================
Nocturna CONSERVE tout : projets, missions, exécutions de code (avec analyse
d'erreurs), insights/suggestions d'amélioration, et données collectées sur le
web — pour les réutiliser et s'améliorer lors des missions suivantes.

Tables :
  projects  : projets générés (nom, stack, blueprint)
  missions  : missions demandées (texte, statut, résumé)
  runs      : chaque exécution de code/commande (exit, durée, erreurs)
  insights  : analyses et suggestions d'amélioration
  web_data  : données collectées sur les sites (source, extrait)
"""

from __future__ import annotations

import json
import sqlite3
import time
from pathlib import Path

from core.memory import WORKSPACE

DB_PATH = WORKSPACE / "nocturna.db"

SCHEMA = """
CREATE TABLE IF NOT EXISTS projects (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    name        TEXT UNIQUE,
    stack       TEXT,
    blueprint   TEXT,
    created_at  REAL
);
CREATE TABLE IF NOT EXISTS missions (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    project_id  INTEGER,
    mission     TEXT,
    status      TEXT DEFAULT 'running',
    summary     TEXT,
    created_at  REAL,
    finished_at REAL,
    FOREIGN KEY(project_id) REFERENCES projects(id)
);
CREATE TABLE IF NOT EXISTS runs (
    id           INTEGER PRIMARY KEY AUTOINCREMENT,
    project_id   INTEGER,
    kind         TEXT,              -- 'code' ou 'shell'
    language     TEXT,
    snippet      TEXT,              -- code/commande (tronqué)
    exit_code    INTEGER,
    duration_ms  INTEGER,
    stdout       TEXT,
    stderr       TEXT,
    diagnosis    TEXT,              -- analyse d'erreur automatique
    created_at   REAL,
    FOREIGN KEY(project_id) REFERENCES projects(id)
);
CREATE TABLE IF NOT EXISTS insights (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    project_id  INTEGER,
    type        TEXT,               -- 'error' | 'suggestion' | 'success'
    message     TEXT,
    created_at  REAL,
    FOREIGN KEY(project_id) REFERENCES projects(id)
);
CREATE TABLE IF NOT EXISTS web_data (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    source      TEXT,               -- url ou requête
    kind        TEXT,               -- 'search' | 'fetch' | 'scrape'
    title       TEXT,
    content     TEXT,               -- extrait
    created_at  REAL
);
"""


def connect() -> sqlite3.Connection:
    WORKSPACE.mkdir(exist_ok=True)
    conn = sqlite3.connect(DB_PATH, timeout=10)
    conn.row_factory = sqlite3.Row
    return conn


def init_db():
    conn = connect()
    conn.executescript(SCHEMA)
    conn.commit()
    conn.close()


# --------------------------------------------------------------------------
# Helpers (tous tolérants aux pannes : la DB ne doit jamais casser une mission)
# --------------------------------------------------------------------------
def _safe(fn) -> str:  # retourne "" ou un résultat sérialisé
    try:
        return fn()
    except Exception:  # noqa: BLE001
        return ""


def upsert_project(name: str, stack: str, blueprint: dict | None = None) -> int | None:
    def _do():
        conn = connect()
        cur = conn.execute(
            "INSERT INTO projects(name, stack, blueprint, created_at) VALUES (?,?,?,?) "
            "ON CONFLICT(name) DO UPDATE SET stack=excluded.stack, "
            "blueprint=excluded.blueprint",
            (name, stack, json.dumps(blueprint or {}, ensure_ascii=False), time.time()))
        pid = cur.lastrowid or conn.execute(
            "SELECT id FROM projects WHERE name=?", (name,)).fetchone()["id"]
        conn.commit(); conn.close()
        return pid
    r = _safe(_do)
    return int(r) if r else None


def start_mission(project_id: int | None, mission: str) -> int | None:
    def _do():
        conn = connect()
        cur = conn.execute(
            "INSERT INTO missions(project_id, mission, created_at) VALUES (?,?,?)",
            (project_id, mission, time.time()))
        conn.commit(); conn.close()
        return cur.lastrowid
    r = _safe(_do)
    return int(r) if r else None


def finish_mission(mission_id: int | None, summary: str, status: str = "done"):
    def _do():
        conn = connect()
        conn.execute("UPDATE missions SET status=?, summary=?, finished_at=? WHERE id=?",
                     (status, summary[:2000], time.time(), mission_id))
        conn.commit(); conn.close()
    _safe(_do)


def log_run(project_id: int | None, kind: str, language: str, snippet: str,
            exit_code: int, duration_ms: int, stdout: str, stderr: str,
            diagnosis: str = ""):
    def _do():
        conn = connect()
        conn.execute(
            "INSERT INTO runs(project_id, kind, language, snippet, exit_code, "
            "duration_ms, stdout, stderr, diagnosis, created_at) "
            "VALUES (?,?,?,?,?,?,?,?,?,?)",
            (project_id, kind, language, snippet[:500], exit_code, duration_ms,
             stdout[:1500], stderr[:1500], diagnosis[:500], time.time()))
        conn.commit(); conn.close()
    _safe(_do)


def log_insight(project_id: int | None, itype: str, message: str):
    def _do():
        conn = connect()
        conn.execute(
            "INSERT INTO insights(project_id, type, message, created_at) "
            "VALUES (?,?,?,?)", (project_id, itype, message[:600], time.time()))
        conn.commit(); conn.close()
    _safe(_do)


def log_web_data(source: str, kind: str, title: str, content: str):
    def _do():
        conn = connect()
        conn.execute(
            "INSERT INTO web_data(source, kind, title, content, created_at) "
            "VALUES (?,?,?,?,?)", (source[:300], kind, title[:200],
                                   content[:2000], time.time()))
        conn.commit(); conn.close()
    _safe(_do)


def note_file(project_id: int | None, path: str):  # léger : via insights de type file
    log_insight(project_id, "file", f"fichier écrit : {path}")


# --------------------------------------------------------------------------
# Consultation — utilisée par l'agent (outil db_query) et par l'UI
# --------------------------------------------------------------------------
def db_stats() -> dict:
    def _do():
        conn = connect()
        q = lambda sql: conn.execute(sql).fetchone()[0]  # noqa: E731
        stats = {
            "projects": q("SELECT COUNT(*) FROM projects"),
            "missions": q("SELECT COUNT(*) FROM missions"),
            "runs": q("SELECT COUNT(*) FROM runs"),
            "runs_ok": q("SELECT COUNT(*) FROM runs WHERE exit_code=0"),
            "insights": q("SELECT COUNT(*) FROM insights"),
            "web_data": q("SELECT COUNT(*) FROM web_data"),
        }
        stats["success_rate"] = (round(100 * stats["runs_ok"] / stats["runs"], 1)
                                 if stats["runs"] else None)
        stats["recent_insights"] = [
            dict(r) for r in conn.execute(
                "SELECT type, message, datetime(created_at,'unixepoch') as ts "
                "FROM insights ORDER BY id DESC LIMIT 8")]
        stats["worst_errors"] = [
            dict(r) for r in conn.execute(
                "SELECT diagnosis, COUNT(*) as n FROM runs WHERE exit_code!=0 "
                "AND diagnosis!='' GROUP BY diagnosis ORDER BY n DESC LIMIT 5")]
        conn.close()
        return stats
    return _safe(_do) or {}


def project_history(name: str) -> dict:
    """Historique complet d'un projet : missions, exécutions, insights."""
    def _do():
        conn = connect()
        proj = conn.execute("SELECT * FROM projects WHERE name=?", (name,)).fetchone()
        if not proj:
            return {}
        pid = proj["id"]
        return {
            "project": dict(proj),
            "missions": [dict(r) for r in conn.execute(
                "SELECT mission, status, summary FROM missions WHERE project_id=? "
                "ORDER BY id DESC LIMIT 10", (pid,))],
            "recent_runs": [dict(r) for r in conn.execute(
                "SELECT kind, language, exit_code, diagnosis FROM runs "
                "WHERE project_id=? ORDER BY id DESC LIMIT 10", (pid,))],
            "insights": [dict(r) for r in conn.execute(
                "SELECT type, message FROM insights WHERE project_id=? "
                "ORDER BY id DESC LIMIT 12", (pid,))],
        }
    return _safe(_do) or {}


def improvement_report(name: str) -> str:
    """Rapport 'que faut-il améliorer' — construit depuis les données historiques."""
    hist = project_history(name)
    if not hist:
        return f"Aucun historique DB pour le projet '{name}'."
    fails = [r for r in hist["recent_runs"] if r["exit_code"] not in (0, None)]
    lines = [f"📊 RAPPORT D'AMÉLIORATION — {name} (stack: {hist['project']['stack']})"]
    if fails:
        lines.append("Échecs récents à corriger en priorité :")
        for f in fails[:5]:
            lines.append(f"  - [{f['kind']}/{f['language']}] {f['diagnosis'] or 'erreur inconnue'}")
    else:
        lines.append("✅ Aucun échec récent enregistré.")
    sug = [i["message"] for i in hist["insights"] if i["type"] == "suggestion"]
    if sug:
        lines.append("Suggestions précédentes :")
        for s in sug[:5]:
            lines.append(f"  - {s}")
    return "\n".join(lines)


# Initialisation à l'import du module (idempotent)
init_db()
