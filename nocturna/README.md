# 🌙 Nocturna v2 — Agent IA de développement autonome

**Nocturna** est un agent IA open-source qui fait ce que **Bolt.new** et **Lovable** font :
générer des **sites web complets**, des **algorithmes testés**, des **applications Android (APK)**
et des **APIs backend** — en collectant les données nécessaires **sur Internet**, avec des
**modèles LLM gratuits**. Il dispose de son **environnement de test intégré** (sandbox avec
diagnostic d'erreurs et suggestions d'amélioration) et d'une **base de données SQLite**
dans laquelle il conserve tout pour l'exploiter plus tard.

```
MISSION UTILISATEUR
      │
      ▼
📐 ARCHITECTE ──► blueprint JSON (stack, features, fichiers, commandes de build)
      │                 └─ scrape_site / web_search / web_fetch (collecte de données)
      ▼
🏗️ SCAFFOLDER ──► base de projet exécutable (templates réels, sans LLM)
      ▼
💻 DÉVELOPPEUR ─► implémentation complète du code (tous langages)
      ▼
🧪 TESTEUR ────► build + tests ──┐
      │       └─ échec ──────────┤──► boucle de correction automatique (max N)
      │       └─ succès ─────────┘
      ▼
🔍 RELECTEUR ──► rapport de livraison
```

## 🧪 Environnement de test intégré (sandbox)

Tout code écrit par Nocturne passe par son **propre environnement de test** :
1. **Exécution isolée** (9 langages + shell : npm, gradle, pytest…)
2. **Diagnostic automatique** des erreurs (15 patterns : NameError, ModuleNotFoundError,
   erreurs npm/compilation… → explication + piste de correction en langage clair)
3. **Journalisation complète** en base : exit code, durée, sortie, diagnostic
4. **Suggestions d'amélioration** : `python3 nocturna.py db --project X --improve`
   génère le rapport "quoi corriger / améliorer" à partir de l'historique réel des tests

## 🗄️ Base de données interne (SQLite — `workspace/nocturna.db`)

| Table | Contenu |
|-------|---------|
| `projects` | projets générés + blueprints JSON |
| `missions` | chaque mission (texte, statut, résumé, dates) |
| `runs` | **chaque exécution** : code/commande, exit, durée, diagnostic |
| `insights` | erreurs, succès et suggestions d'amélioration |
| `web_data` | données collectées sur les sites (recherches, scrapes) |

```bash
python3 nocturna.py db                      # statistiques globales
python3 nocturna.py db --project biblio_api # historique complet d'un projet
python3 nocturna.py db --project biblio_api --improve  # rapport d'amélioration
```
L'agent lui-même peut interroger sa base via les outils `db_query` et
`improvement_report` — il **réutilise** ses apprentissages entre les missions.

## 🌐 Interface web déployée

Une interface Next.js pilote Nocturna en direct :
- **Formulaire de mission** (mode, stack, nom, étapes max)
- **Console en direct** (polling du log de l'agent en cours)
- **Explorateur de projets** (arborescence + contenu + aperçu HTML)
- **Panneau base de données** (stats, taux de succès, dernières insights)

APIs : `POST /api/nocturna/start` · `GET /api/nocturna/status?id=` ·
`GET /api/nocturna/projects` · `GET /api/nocturna/project?name=&file=`

## 📦 Repositories open-source réels utilisés

| Repo | Rôle |
|------|------|
| [xtekky/gpt4free](https://github.com/xtekky/gpt4free) ⭐65k+ | Modèles **gratuits sans clé API** (backend `g4f`) |
| [nilupulk/claude-code-free](https://github.com/nilupulk/claude-code-free) | Modèles `:free` OpenRouter (Llama 3.3 70B, DeepSeek V3, Qwen 72B…) |
| [stackblitz-labs/bolt.diy](https://github.com/stackblitz-labs/bolt.diy) ⭐ | Architecture inspirée : LLM → fichiers → sandbox → preview |
| [firecrawl/open-lovable](https://github.com/firecrawl/open-lovable) ⭐29k | Technique de clonage de site : scrape → analyse → génération |
| [decolua/9router](https://github.com/decolua/9router) / [Wei-Shaw/claude-relay-service](https://github.com/Wei-Shaw/claude-relay-service) ⭐12.9k | Relay auto-hébergés (backend `compat`) |
| [ddgs](https://github.com/DeDAn/ddgs) | Recherche web sans clé |

## 🚀 Commandes

```bash
pip install -r requirements.txt

# Site web complet (pipeline complet : architecte → code → tests)
python3 nocturna.py build "Site e-commerce pour une librairie avec panier"

# Cloner un site existant (open-lovable) — option --react pour du React/Vite
python3 nocturna.py clone https://example.com
python3 nocturna.py clone https://example.com --react

# Algorithme avec tests unitaires et benchmark
python3 nocturna.py algo "quicksort avec gestion des doublons"

# Application Android native (projet Gradle/Kotlin → APK)
python3 nocturna.py apk "app todo avec notifications" --package com.nocturna.todo

# API backend
python3 nocturna.py build "API REST de gestion de tâches" --stack flask_api

# Mission libre / interactif / scaffold instantané (sans LLM)
python3 nocturna.py run "mission libre"
python3 nocturna.py chat
python3 nocturna.py scaffold web_html "mon site" --name mon_site
```

**Backends LLM gratuits** : `--backend g4f` (défaut, aucune clé) · `--backend openrouter`
(clé gratuite sur [openrouter.ai](https://openrouter.ai)) · `--backend compat` (relay
auto-hébergé type [claude-relay-service], [9router], Ollama…)

## 🛠️ Capacités de codage

| Domaine | Détails |
|---------|---------|
| **Sites web** | HTML/CSS/JS modernes (dark mode, responsive), React/Vite |
| **Algorithmes** | Tous langages + tests unitaires + benchmarks de complexité |
| **Android/APK** | Projet Gradle complet (Kotlin, Manifest, layouts, `build.sh` → `assembleDebug`) |
| **APIs** | Flask (Python), Node.js (sans dépendance) |
| **Exécution** | Python, JS/TS, C, C++, Java, Go, Rust, Ruby, Bash |
| **Collecte web** | Recherche (ddgs), navigation (scraping textuel), clonage de structure de site |

## 📁 Architecture du code

```
nocturna/
├── nocturna.py            # CLI : build / clone / algo / apk / run / scaffold / chat
├── core/
│   ├── orchestrator.py    # Pipeline 5 phases (type Bolt/Lovable)
│   ├── protocol.py        # Protocole d'actions JSON + parsing robuste
│   ├── memory.py          # Blueprint persistant + journal de session JSONL
│   └── llm.py             # 3 backends gratuits (g4f / OpenRouter / compat)
├── agents/                # 📐 Architecte · 💻 Développeur · 🧪 Testeur · 🔍 Relecteur
│   ├── base.py            # Boucle d'actions partagée (LLM → outil → observation)
│   └── architect.py …
├── tools/
│   ├── web.py             # web_search · web_fetch · scrape_site (clonage)
│   ├── executor.py        # run_code multi-langages + shell (npm, gradle, pytest…)
│   └── registry.py        # Registre central des actions
├── builders/scaffold.py   # Scaffolds déterministes depuis templates (sans LLM)
├── templates/             # Projets réels exécutables :
│   ├── web_html/          #   site statique moderne
│   ├── web_react/         #   app React + Vite
│   ├── android_app/       #   projet Android Gradle complet (APK)
│   ├── flask_api/ · node_api/
│   └── algorithm_python/  #   algo + tests
└── workspace/             # Projets générés + journaux (ex : librairie/, quicksort/)
```

## ✅ Preuves d'exécution (tests réels)

- **Site librairie** : catalogue dynamique de 3 livres, modale, formulaire validé,
  audit syntaxique `node --check` passé par le testeur (`workspace/librairie/`).
- **Quicksort 3-voies** (median-of-three, insertion-sort fallback, stats) : validé sur
  10 000 éléments en 7,7 ms, doublons gérés (`workspace/quicksort/`).
- **Scaffolds** : Android (9 fichiers, package déplacé correctement), algo (tests ✅),
  Node API (`node --check` ✅), web HTML (3 fichiers ✅).
- **Scraping** : structure de Hacker News extraite (nav, liens, titres).

## ⚠️ Limites honnêtes

- Les providers `g4f` sont communautaires : lenteur/disponibilité variables → cascade de
  fallbacks + backends alternatifs (`openrouter`, `compat`).
- La génération d'**APK** produit un projet Gradle complet : le build final nécessite
  Android SDK (`./build.sh` ou Android Studio).
- Respecter les CGU des sites scrapés et des providers gratuits.
