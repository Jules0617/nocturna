"""
Nocturna — Environnement de test intégré (le "sandbox" de l'agent)
==================================================================
Chaque code écrit par l'agent passe ICI avant d'être jugé valide :
  1. exécution isolée (run_code / shell),
  2. capture stdout/stderr/exit/durée,
  3. DIAGNOSTIC automatique des erreurs (patterns connus),
  4. journalisation en base SQLite (runs + insights),
  5. génération de SUGGESTIONS d'amélioration exploitables par l'agent
     et lors des missions suivantes (mémoire long terme).
"""

from __future__ import annotations

import re
import time

from core.database import log_insight, log_run, log_web_data
from tools.executor import run_code as _run_code
from tools.executor import shell as _shell
from tools.web import web_fetch as _web_fetch
from tools.web import web_search as _web_search

# --- Patterns de diagnostic -------------------------------------------------
ERROR_PATTERNS = [
    (r"ModuleNotFoundError: No module named '([^']+)'",
     "Module Python '{0}' manquant → pip install {0} ou ajuster sys.path"),
    (r"ImportError: cannot import name '([^']+)'",
     "Import invalide '{0}' → vérifier le nom dans le module source"),
    (r"SyntaxError", "Erreur de syntaxe Python → relire la ligne indiquée"),
    (r"IndentationError", "Mauvaise indentation → uniformiser (4 espaces)"),
    (r"NameError: name '([^']+)'",
     "Variable/fonction '{0}' non définie → la déclarer ou corriger le nom"),
    (r"TypeError: .*missing.*argument", "Argument obligatoire manquant à un appel"),
    (r"IndexError", "Dépassement d'index → vérifier la longueur des listes"),
    (r"KeyError: '([^']*)'", "Clé '{0}' absente du dictionnaire → .get() ou vérif"),
    (r"npm ERR!", "Erreur npm → vérifier package.json et relancer npm install"),
    (r"Cannot find module", "Module Node manquant → npm install"),
    (r"compilation terminated|error: expected", "Erreur de compilation C/C++"),
    (r"error: could not compile", "Erreur de compilation Rust (cargo/rustc)"),
    (r"error: expected", "Erreur de syntaxe au compile → lire la ligne indiquée"),
    (r"Traceback", "Traceback Python → lire la dernière exception"),
    (r"FATAL|Exception", "Exception non gérée → ajouter try/except ciblé"),
]


def diagnose(output: str, exit_code: int) -> str:
    """Analyse sortie d'exécution → diagnostic + suggestion en langage clair."""
    if exit_code == 0:
        return ""
    for pattern, advice in ERROR_PATTERNS:
        m = re.search(pattern, output)
        if m:
            return advice.format(*m.groups()) if "{0}" in advice else advice
    return f"Échec exit={exit_code} → analyser le stderr ci-dessous"


class Sandbox:
    """Environnement de test personnel de Nocturna — logue et apprend."""

    def __init__(self, project=None):
        self.project = project  # core.memory.ProjectMemory | None
        self._pid = self._project_id()

    def _project_id(self):
        if self.project is None:
            return None
        from core.database import upsert_project
        return upsert_project(self.project.name, "", None)

    # ---- exécution de code -------------------------------------------------
    def execute_code(self, code: str, language: str = "python",
                     timeout: int = 60) -> str:
        t0 = time.time()
        raw = _run_code(code, language, timeout)
        duration = int((time.time() - t0) * 1000)
        exit_code = self._extract_exit(raw)
        diag = diagnose(raw, exit_code)
        log_run(self._pid, "code", language, code, exit_code, duration,
                raw[:1500], "", diag)
        if exit_code != 0:
            log_insight(self._pid, "error", diag or f"échec {language}")
        else:
            log_insight(self._pid, "success",
                        f"{language} OK en {duration} ms — {len(code)} chars testés")
        return self._format(raw, diag, duration)

    # ---- commandes shell (build, tests, install) ----------------------------
    def execute_shell(self, command: str, timeout: int = 120,
                      cwd=None) -> str:
        t0 = time.time()
        raw = _shell(command, timeout, cwd)
        duration = int((time.time() - t0) * 1000)
        exit_code = self._extract_exit(raw)
        diag = diagnose(raw, exit_code)
        log_run(self._pid, "shell", "bash", command, exit_code, duration,
                raw[:1500], "", diag)
        if exit_code != 0:
            log_insight(self._pid, "error", diag or f"shell a échoué : {command[:80]}")
        return self._format(raw, diag, duration)

    # ---- collecte web : tout est conservé en base ---------------------------
    def web_search_logged(self, query: str, max_results: int = 6) -> str:
        raw = _web_search(query, max_results)
        log_web_data(query, "search", f"recherche: {query[:80]}", raw[:2000])
        return raw

    def web_fetch_logged(self, url: str, max_chars: int = 12000) -> str:
        raw = _web_fetch(url, max_chars)
        title = raw.splitlines()[0] if raw else ""
        log_web_data(url, "fetch", title[:200], raw[:2000])
        return raw

    # ---- utilitaires ----------------------------------------------------------
    @staticmethod
    def _extract_exit(raw: str) -> int:
        import re as _re
        m = _re.search(r"exit=(\d+)", raw)
        return int(m.group(1)) if m else (1 if ("Erreur" in raw or "échou" in raw) else 0)

    @staticmethod
    def _format(raw: str, diag: str, duration_ms: int) -> str:
        parts = []
        if diag:
            parts.append(f"🔎 DIAGNOSTIC SANDBOX : {diag}")
        parts.append(f"⏱️ durée : {duration_ms} ms")
        parts.append(raw)
        return "\n".join(parts)


def sandbox_suggestions(project) -> str:
    """Ce que l'environnement de test recommande d'améliorer sur le projet."""
    from core.database import improvement_report
    return improvement_report(project.name)
