"""
Nocturna — Exécution multi-langages + shell (le "sandbox" de Nocturna)
======================================================================
Langages exécutables : python, javascript, typescript, bash, c, cpp, java,
go, rust, ruby. Shell pour npm/gradle/pip/pytest etc.
"""

from __future__ import annotations

import os
import shlex
import shutil
import subprocess
import sys
import time
import traceback
from pathlib import Path

_WORKSPACE_DIR = os.environ.get("NOCTURNA_WORKSPACE") or (
    Path(__file__).resolve().parent.parent / "workspace")
TOOL_WORK = Path(_WORKSPACE_DIR) / "_exec"
TOOL_WORK.mkdir(parents=True, exist_ok=True)

EXT = {"python": "py", "javascript": "js", "js": "js", "typescript": "ts", "ts": "ts",
       "bash": "sh", "sh": "sh", "ruby": "rb", "go": "go", "c": "c", "cpp": "cpp",
       "c++": "cpp", "java": "java", "rust": "rs"}


def shell(command: str, timeout: int = 120, cwd: Path | None = None) -> str:
    """Exécute une commande shell (build, tests, install…) avec plafond de temps."""
    try:
        proc = subprocess.run(command, shell=True, capture_output=True, text=True,
                              timeout=timeout, cwd=str(cwd or TOOL_WORK))
        out = f"$ {command}\n"
        if proc.stdout:
            out += f"STDOUT:\n{proc.stdout[:5000]}\n"
        if proc.stderr:
            out += f"STDERR:\n{proc.stderr[:3000]}\n"
        out += f"[exit={proc.returncode}]"
        return out[:8000]
    except subprocess.TimeoutExpired:
        return f"Timeout ({timeout}s) : {command}"
    except Exception:  # noqa: BLE001
        return f"Erreur shell :\n{traceback.format_exc()[:2000]}"


def run_code(code: str, language: str = "python", timeout: int = 60) -> str:
    language = language.lower().strip()
    ext = EXT.get(language)
    if ext is None:
        return f"Langage inconnu : {language}. Supportés : {sorted(set(EXT))}"
    script = TOOL_WORK / f"snippet_{int(time.time() * 1000)}.{ext}"
    script.write_text(code, encoding="utf-8")

    try:
        if language == "python":
            proc = subprocess.run([sys.executable, str(script)], capture_output=True,
                                  text=True, timeout=timeout, cwd=str(TOOL_WORK))
        elif language in ("javascript", "js", "typescript", "ts", "bash", "sh", "ruby", "go"):
            cmd = {"javascript": ["node"], "js": ["node"], "typescript": ["npx", "tsx"],
                   "ts": ["npx", "tsx"], "bash": ["bash"], "sh": ["bash"],
                   "ruby": ["ruby"], "go": ["go", "run"]}[language]
            proc = subprocess.run(cmd + [str(script)], capture_output=True, text=True,
                                  timeout=timeout, cwd=str(TOOL_WORK))
        elif language in ("c", "cpp", "c++", "java", "rust"):
            specs = {
                "c": ("gcc", "gcc {f} -o {o} && {o}"),
                "cpp": ("g++", "g++ {f} -o {o} && {o}"),
                "c++": ("g++", "g++ {f} -o {o} && {o}"),
                "java": ("javac", "javac {f} && java {b}"),
                "rust": ("rustc", "rustc {f} -o {o} && {o}"),
            }
            compiler, tmpl = specs[language]
            if not shutil.which(compiler):
                return f"Compilateur `{compiler}` absent de cet environnement."
            exe = script.with_suffix("")
            cmd = tmpl.format(f=shlex.quote(str(script)), o=shlex.quote(str(exe)),
                              b=script.stem)
            pre = subprocess.run(cmd, shell=True, capture_output=True, text=True,
                                 cwd=str(TOOL_WORK))
            if pre.returncode != 0:
                return f"Compilation échouée :\n{pre.stderr[:4000]}"
            run_cmd = [str(exe)] if language != "java" else [script.stem]
            proc = subprocess.run(run_cmd, capture_output=True, text=True,
                                  timeout=timeout, cwd=str(TOOL_WORK))
        else:
            return f"Langage non exécutable : {language}"

        out = f"=== SORTIE ({language}) ===\n{proc.stdout}"
        if proc.stderr:
            out += f"\n=== ERREURS ===\n{proc.stderr[:4000]}"
        out += f"\n=== exit={proc.returncode} ==="
        return out[:8000]
    except subprocess.TimeoutExpired:
        return f"Exécution interrompue : délai dépassé ({timeout}s)."
    except Exception:  # noqa: BLE001
        return f"Erreur :\n{traceback.format_exc()[:3000]}"
