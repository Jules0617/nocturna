# 🌙 Nocturna — Agent IA conversationnel & codeur (v5)

> Développé par **Delfa Frost** — [github.com/Jules0617](https://github.com/Jules0617)

Nocturna est un **agent de codage autonome** propulsé par des LLM **100 % gratuits** (gpt4free + OpenRouter `:free`). Il conçoit, code, teste et corrige seul des projets réels : sites web, algorithmes, APIs, applications Android — comme Bolt.new ou Lovable, mais open source et sans frais.

## ✨ Capacités

| Capacité | Détail |
|---|---|
| 🌐 **Sites web** | HTML/CSS/JS, React (Vite) — scaffolding déterministe + code généré par LLM |
| 🧮 **Algorithmes** | Python, C, C++, Java, Rust, Go, JS… exécutés et testés dans un sandbox |
| 📱 **APK Android** | Projet Gradle/Kotlin complet, prêt à compiler dans Android Studio |
| 🔌 **APIs** | Flask (Python) / Node.js (Express) |
| 🔍 **Collecte web** | Recherche + extraction de données réelles (requests + BeautifulSoup), tracées en base |
| 🧪 **Auto-test** | Agent Tester : exécution → diagnostic de 15 patterns d'erreurs → correction automatique |
| 🧠 **Mémoire persistante** | SQLite (5 tables) : projets, missions, exécutions, insights, données web |

## 🏗️ Architecture

```
nocturna/                 ← Agent Python autonome
├── nocturna.py           ← CLI (build / clone / algo / apk / run / scaffold / chat / db)
├── core/
│   ├── llm.py            ← 3 backends LLM gratuits (G4F cascade, OpenRouter :free, OpenAI-compat)
│   ├── protocol.py       ← Protocole ReAct JSON + extraction robuste des actions
│   ├── memory.py         ← Mémoire projet (workspace, blueprint, journal JSONL)
│   ├── database.py       ← SQLite persistante + rapports d'amélioration
│   ├── sandbox.py        ← Exécution isolée + diagnostic d'erreurs en français
│   └── orchestrator.py   ← Pipeline 5 phases
├── agents/               ← Architect → Scaffolder → Developer → Tester → Reviewer
├── tools/                ← Exécution 9 langages, web search/fetch
└── builders/templates/   ← 6 stacks de scaffolding

src/                      ← Site web de contrôle (Next.js 15)
├── app/                  ← Interface glassmorphism : missions, console live, explorateur
└── app/api/nocturna/     ← API : start / status / projects / project / preview
```

**Pipeline autonome :**
1. 📐 **Architect** — analyse la mission, collecte des données sur le web, rédige un blueprint
2. 🏗️ **Scaffolder** — génère la structure déterministe du projet (sans LLM)
3. 💻 **Developer** — écrit le code fichier par fichier via le protocole ReAct
4. 🧪 **Tester** — exécute, diagnostique, corrige automatiquement (build → fix)
5. 🔍 **Reviewer** — rapport final + insights stockés en base

## 🚀 Démarrage rapide

### 1. L'agent Python

```bash
cd nocturna
pip install g4f requests beautifulsoup4

# Générer un site web complet
python3 nocturna.py build "Crée un site vitrine pour une librairie avec catalogue et contact"

# Un algorithme testé et corrigé automatiquement
python3 nocturna.py algo "quicksort optimisé avec pivot médian de trois" --lang python

# Une API Flask
python3 nocturna.py build "API REST de gestion de tâches" --stack flask_api

# Statistiques de la base de connaissances
python3 nocturna.py db stats
```

### 2. Le site de contrôle

```bash
bun install   # ou npm install
bun run dev   # http://localhost:3000
```

Interface : formulaire de mission, console d'exécution en direct (polling 2 s), explorateur de fichiers générés, aperçu HTML avec CSS/JS inlinés, tableau de bord de la base de données.

## ☁️ Déploiement Vercel

Le site est déployable sur Vercel en un clic :

[![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https://github.com/Jules0617/nocturna)

> ⚠️ **Note importante** : les missions exécutent l'agent Python en sous-processus (filesystem + SQLite). Sur Vercel (serverless, éphémère), l'interface, la consultation des projets et l'aperçu fonctionnent, mais l'exécution complète des missions nécessite un hôte avec Python persistant (VPS, Railway, Render…) ou l'agent lancé en local : le site se connecte alors à `NOCTURNA_DIR`.

Variables d'environnement optionnelles :

| Variable | Rôle |
|---|---|
| `NOCTURNA_DIR` | Chemin vers l'agent Python |
| `NOCTURNA_WORKSPACE` | Workspace persistant (ex. `/tmp/nocturna-workspace` sur Vercel) |
| `NOCTURNA_PYTHON` | Binaire Python à utiliser |

## 🧠 LLM gratuits utilisés

| Backend | Modèles | Clé requise |
|---|---|---|
| **gpt4free** (défaut) | Cascade `AnyProvider` | ❌ Aucune |
| **OpenRouter** `:free` | Llama 3.3 70B, DeepSeek V3 | Optionnelle |
| **OpenAI-compat** | Tout endpoint compatible | ✅ |

## 🧠 Pipeline de compréhension (v5 — interface conversationnelle)

L'interface web (`src/app/page.tsx`) est un **agent conversationnel style Claude** avec un pipeline en 2 étapes :

1. **Compréhension de l'intention** — heuristique locale (économise un appel LLM pour les messages courts/évidents), puis **planner LLM** (JSON : `intent` ∈ chat|code|problem|search|clarify, `needs_realtime`, `search_queries`, `goal`).
2. **Recherche temps réel** — si `needs_realtime` : Bing RSS + Google News RSS (sans clé, voir `src/lib/web-search.ts`), les résultats sont injectés dans le prompt et les sources `[1](url)` sont rendues en chips cliquables.
3. **Résolution** — Delfa Gemini v3 par défaut (chaîne de secours : delfa-gemini → deepseek-v4 → pollinations), réponse directe avec artifacts ` ```nocturna-artifact ` rendus dans un panneau live.

## 👤 Auteur — Delfa Frost

- GitHub : [github.com/Jules0617](https://github.com/Jules0617)
- API IA gratuites fournies par Delfa : [delfaapi.vercel.app](https://delfaapi.vercel.app) (Gemini v3, Gemini, DeepSeek V4 — sans clé)

## 📄 Licence

MIT — Jules0617
