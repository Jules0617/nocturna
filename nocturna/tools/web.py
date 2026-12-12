"""
Nocturna — Outils web (recherche + scraping/collecte de données)
================================================================
- ddgs       (open-source)  : recherche sans clé
- bs4/requests              : navigation et extraction de contenu
- Technique open-lovable    : extraire le HTML d'un site pour le cloner
"""

from __future__ import annotations

import json
import re

import requests
from bs4 import BeautifulSoup

HEADERS = {
    "User-Agent": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 "
                  "(KHTML, like Gecko) Chrome/126.0 Safari/537.36"
}


def web_search(query: str, max_results: int = 6) -> str:
    try:
        from ddgs import DDGS
        results = []
        with DDGS() as ddgs:
            for r in ddgs.text(query, max_results=max_results):
                results.append(f"[{r.get('title', '')}]({r.get('href', '')})\n{r.get('body', '')}")
        return "\n\n".join(results) or "Aucun résultat."
    except Exception as err:  # noqa: BLE001
        return f"Erreur recherche : {err}"


def _html_to_text(html: str) -> str:
    soup = BeautifulSoup(html, "html.parser")
    for tag in soup(["script", "style", "noscript", "svg", "iframe"]):
        tag.decompose()
    lines = [ln.strip() for ln in soup.get_text(separator="\n").splitlines()]
    return "\n".join(ln for ln in lines if ln)


def web_fetch(url: str, max_chars: int = 12000) -> str:
    """Collecte le contenu textuel d'un site (docs, données, articles…)."""
    if not re.match(r"^https?://", url):
        return "Erreur : URL doit commencer par http(s)://"
    try:
        resp = requests.get(url, headers=HEADERS, timeout=25)
        ctype = resp.headers.get("content-type", "")
        if "json" in ctype:
            body = json.dumps(resp.json(), indent=2, ensure_ascii=False)
        elif "html" in ctype or "text" in ctype or ctype == "":
            body = _html_to_text(resp.text)
        else:
            return f"Contenu binaire ({ctype}) — {len(resp.content)} octets."
        if len(body) > max_chars:
            body = body[:max_chars] + f"\n…[tronqué, {len(body)} caractères]"
        return f"URL: {url}\nStatut: {resp.status_code}\n\n{body}"
    except Exception as err:  # noqa: BLE001
        return f"Erreur fetch {url} : {err}"


def scrape_structure(url: str) -> str:
    """
    Mode "open-lovable" : extrait la STRUCTURE d'un site (sections, nav,
    textes, couleurs, images) pour que l'agent puisse le recréer en code.
    """
    try:
        resp = requests.get(url, headers=HEADERS, timeout=25)
        soup = BeautifulSoup(resp.text, "html.parser")
        info = {"title": soup.title.string if soup.title else "",
                "meta": [], "headings": [], "nav_links": [], "images": [],
                "colors": set(), "sections": []}
        for m in soup.find_all("meta")[:8]:
            if m.get("name") or m.get("property"):
                info["meta"].append({(m.get("name") or m.get("property")): m.get("content", "")[:120]})
        for h in soup.find_all(["h1", "h2", "h3"])[:15]:
            info["headings"].append(f"{h.name}: {h.get_text(strip=True)[:100]}")
        for a in soup.find_all("a", href=True)[:20]:
            info["nav_links"].append(f"{a.get_text(strip=True)[:40]} -> {a['href'][:80]}")
        for img in soup.find_all("img")[:10]:
            src = img.get("src", "")
            if src:
                info["images"].append(src[:120])
        for el in soup.find_all(style=True)[:20]:
            for c in re.findall(r"(#[0-9a-fA-F]{3,6}|rgb\([^)]+\))", el["style"]):
                info["colors"].add(c)
        for sec in soup.find_all(["header", "main", "section", "footer", "article"])[:12]:
            info["sections"].append(
                f"<{sec.name} class='{sec.get('class', '')}'> "
                + sec.get_text(separator=" ", strip=True)[:150])
        info["colors"] = sorted(info["colors"])[:15]
        return f"STRUCTURE DE {url}\n" + json.dumps(info, indent=1, ensure_ascii=False)[:6000]
    except Exception as err:  # noqa: BLE001
        return f"Erreur scraping {url} : {err}"
