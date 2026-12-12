"""
Nocturna — Backends LLM gratuits (inspiré des providers de bolt.diy)
====================================================================
- g4f        : https://github.com/xtekky/gpt4free        (gratuit, sans clé)
- OpenRouter : modèles ":free" (Llama 3.3 70B, DeepSeek V3, Qwen 72B…)
- compat     : tout endpoint OpenAI-compatible (claude-relay-service,
               9router, openapis, LiteLLM, Ollama local…)
"""

from __future__ import annotations

import json
import os
import time
from abc import ABC, abstractmethod

G4F_MODEL_CASCADE = [
    ("AnyProvider", ""),          # meta-provider g4f : route vers un provider actif
    ("Pollinations", "openai-large"),
    ("Liaobots", "gpt-4o"),
]

OPENROUTER_FREE_MODELS = [
    "meta-llama/llama-3.3-70b-instruct:free",
    "deepseek/deepseek-chat-v3-0324:free",
    "qwen/qwen-2.5-72b-instruct:free",
    "google/gemini-2.0-flash-exp:free",
    "mistralai/mistral-small-3.1-24b-instruct:free",
]


class LLMBackend(ABC):
    name: str = "base"

    @abstractmethod
    def chat(self, messages: list[dict], max_retries: int = 3) -> str: ...


class G4FBackend(LLMBackend):
    """Backend gratuit basé sur le repo open-source gpt4free (aucune clé requise)."""
    name = "g4f"

    def __init__(self, model: str | None = None, provider: str | None = None):
        from g4f.client import Client
        self.client = Client()
        self._explicit_model = model
        self._explicit_provider = provider

    def chat(self, messages: list[dict], max_retries: int = 3) -> str:
        import g4f
        last_err = None
        combos = (
            [(self._explicit_provider, self._explicit_model)]
            if self._explicit_model else G4F_MODEL_CASCADE
        )
        for provider_name, model in combos:
            for attempt in range(max_retries):
                try:
                    kwargs = {"messages": messages, "model": model or None}
                    if provider_name:
                        provider = getattr(g4f.Provider, provider_name, None)
                        if provider is None:
                            break
                        kwargs["provider"] = provider
                    response = self.client.chat.completions.create(**kwargs)
                    if response and getattr(response, "choices", None):
                        text = response.choices[0].message.content
                        if text and text.strip():
                            return text
                except Exception as err:  # noqa: BLE001
                    last_err = err
                    time.sleep(1.0 * (attempt + 1))
        raise RuntimeError(f"Tous les providers g4f ont échoué : {last_err}")


class OpenRouterBackend(LLMBackend):
    """Backend https://openrouter.ai — modèles gratuits ':free'."""
    name = "openrouter"

    def __init__(self, api_key: str | None = None, model: str | None = None):
        self.api_key = api_key or os.environ.get("OPENROUTER_API_KEY", "")
        self.model = model or OPENROUTER_FREE_MODELS[0]
        if not self.api_key:
            raise RuntimeError("Clé OpenRouter manquante (export OPENROUTER_API_KEY).")

    def chat(self, messages: list[dict], max_retries: int = 3) -> str:
        import requests
        url = "https://openrouter.ai/api/v1/chat/completions"
        headers = {"Authorization": f"Bearer {self.api_key}", "Content-Type": "application/json"}
        models = [self.model] + [m for m in OPENROUTER_FREE_MODELS if m != self.model]
        last_err = None
        for model in models[: max_retries + 1]:
            for attempt in range(max_retries):
                try:
                    resp = requests.post(url, headers=headers,
                                         json={"model": model, "messages": messages}, timeout=120)
                    if resp.status_code == 200:
                        content = resp.json()["choices"][0]["message"]["content"]
                        if content and content.strip():
                            return content
                    last_err = resp.text[:300]
                except Exception as err:  # noqa: BLE001
                    last_err = err
                    time.sleep(1.0 * (attempt + 1))
        raise RuntimeError(f"OpenRouter a échoué : {last_err}")


class OpenAICompatBackend(LLMBackend):
    """Endpoint compatible OpenAI : relay Claude, 9router, LiteLLM, Ollama…"""
    name = "openai-compat"

    def __init__(self, base_url: str, api_key: str = "admin", model: str | None = None):
        self.base_url = base_url.rstrip("/")
        self.api_key = api_key or os.environ.get("COMPAT_API_KEY", "admin")
        self.model = model or os.environ.get("COMPAT_MODEL", "claude-sonnet-4-5")

    def chat(self, messages: list[dict], max_retries: int = 3) -> str:
        import requests
        url = f"{self.base_url}/chat/completions"
        headers = {"Authorization": f"Bearer {self.api_key}"}
        last_err = None
        for attempt in range(max_retries):
            try:
                resp = requests.post(url, headers=headers,
                                     json={"model": self.model, "messages": messages}, timeout=180)
                if resp.status_code == 200:
                    content = resp.json()["choices"][0]["message"]["content"]
                    if content and content.strip():
                        return content
                last_err = resp.text[:300]
            except Exception as err:  # noqa: BLE001
                last_err = err
            time.sleep(1.0 * (attempt + 1))
        raise RuntimeError(f"Backend {self.base_url} a échoué : {last_err}")


def build_backend(args) -> LLMBackend:
    if args.backend == "openrouter":
        return OpenRouterBackend(api_key=args.api_key, model=args.model)
    if args.backend == "compat":
        base_url = args.base_url or os.environ.get(
            "COMPAT_BASE_URL", "https://api.openapis.online/openai/v1")
        return OpenAICompatBackend(base_url=base_url, api_key=args.api_key or "admin", model=args.model)
    return G4FBackend(model=args.model)
