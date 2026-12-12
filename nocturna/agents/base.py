"""
Nocturna — Phase générique d'agent (boucle d'actions partagée)
==============================================================
Chaque phase (Architect, Developer, Tester, Reviewer) hérite de cette classe
et partage la même boucle : LLM -> JSON d'action -> outil -> observation.
"""

from __future__ import annotations

import json
from typing import Callable

from core.protocol import extract_action, protocol_instructions, validate_action
from tools.registry import execute_tool


class AgentPhase:
    name = "phase"
    emoji = "🤖"

    def __init__(self, llm, memory, max_steps: int = 8, verbose: bool = True):
        self.llm = llm
        self.memory = memory
        self.max_steps = max_steps
        self.verbose = verbose
        self.history: list[dict] = []

    def _print(self, *parts):
        if self.verbose:
            print(*parts)

    # --- boucle générique -----------------------------------------------------
    def loop(self, mission: str, allowed_tools: set[str] | None = None,
             on_action: Callable[[dict], None] | None = None,
             stop_action: str = "finish") -> dict | None:
        """Boucle d'actions ; retourne les args de l'action d'arrêt, sinon None."""
        proto = protocol_instructions()
        if allowed_tools:
            proto += f"\n- RESTRICTION : n'utilise que ces actions : {sorted(allowed_tools)}"
        self.history = [
            {"role": "system", "content": self.system_prompt() + "\n\n" + proto},
            {"role": "user", "content": mission},
        ]
        for step in range(1, self.max_steps + 1):
            self._print(f"\n  {self.emoji} [{self.name}] étape {step}/{self.max_steps}")
            try:
                raw = self.llm.chat(self.history)
            except RuntimeError as err:
                self._print(f"    ⚠️ LLM indisponible : {err}")
                return {"summary": f"Échec backend LLM : {err}", "_error": True}
            self.history.append({"role": "assistant", "content": raw})
            act = extract_action(raw)
            action, args = validate_action(act or {})
            if action is None:
                self.history.append({"role": "user", "content":
                    "ERREUR: réponse non-JSON. Réponds UNIQUEMENT avec le JSON du protocole."})
                continue
            if allowed_tools and action not in allowed_tools and action != stop_action:
                self.history.append({"role": "user", "content":
                    f"Action '{action}' interdite dans cette phase. Actions permises : "
                    f"{sorted(allowed_tools | {stop_action})}."})
                continue

            self.memory.log({"phase": self.name, "step": step,
                             "action": action, "args_keys": list(args)})
            self._print(f"    💭 {str(act.get('thought', ''))[:160]}")
            self._print(f"    ⚙️  {action} {json.dumps(args, ensure_ascii=False)[:120]}")
            if action == stop_action:
                return args
            if on_action:
                on_action(act)
            observation = execute_tool(action, args, self.memory)
            self._print(f"    📥 {observation[:300]}{'…' if len(observation) > 300 else ''}")
            self.history.append({"role": "user", "content":
                f"OBSERVATION ({action}) :\n{observation}\n\nContinue — prochain JSON."})
        return None

    # --- à surcharger ----------------------------------------------------------
    def system_prompt(self) -> str:
        raise NotImplementedError
