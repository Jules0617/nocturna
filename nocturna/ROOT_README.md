# 🌙 Nocturna — Agent IA de développement autonome

**Nocturna** est un agent IA open-source (type Bolt.new / Lovable) qui génère des **sites web
complets**, des **algorithmes testés**, des **applications Android (APK)** et des **APIs backend**
— en collectant les données nécessaires **sur Internet**, avec des **modèles LLM gratuits**
([gpt4free](https://github.com/xtekky/gpt4free), [OpenRouter :free](https://openrouter.ai)).

Il dispose de son **environnement de test intégré** (sandbox avec diagnostic automatique
d'erreurs et suggestions d'amélioration) et d'une **base de données SQLite** dans laquelle
il conserve tout pour l'exploiter plus tard.

[![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2FJules0617%2Fnocturna&env=NOCTURNA_WORKSPACE&project-name=nocturna&repository-name=nocturna)

## Pipeline

```
MISSION → 📐 Architecte → 🏗️ Scaffold → 💻 Développeur → 🧪 Testeur ⟲ corrections → 🔍 Relecteur
```

- **📐 Architecte** : planifie (blueprint JSON) + collecte web (`web_search`, `scrape_site`)
- **🏗️ Scaffolder** : base de projet exécutable depuis des templates réels (sans LLM)
- **💻 Développeur** : implémente le code (tous langages)
- **🧪 Testeur** : build + tests, **boucle de correction automatique**, diagnostics en base
- **🔍 Relecteur** : rapport de livraison

## Commandes CLI

```bash
cd nocturna && pip install -r requirements.txt

python3 nocturna.py build "site e-commerce"        # site complet (LLM)
python3 nocturna.py scaffold web_html "mon site" --name mon_site   # instantané
python3 nocturna.py clone https://example.com --react   # cloner un site (open-lovable)
python3 nocturna.py algo "quicksort avec tests"    # algorithme + tests + benchmark
python3 nocturna.py apk "app todo" --package com.n.todo  # app Android (Gradle/Kotlin)
python3 nocturna.py db                             # stats de la base interne
python3 nocturna.py db --project X --improve       # rapport "quoi améliorer"
python3 nocturna.py chat                           # interactif
```

## Interface web (Next.js)

`bun install && bun run dev` puis http://localhost:3000 :
- **Formulaire de mission** (mode, stack, nom, étapes max)
- **Console en direct** (log du pipeline en temps réel)
- **Explorateur de projets** (arborescence, contenu, aperçu HTML stylé inline)
- **Panneau base de données** (stats, taux de succès, insights)

## Structure

```
├── src/                   # Interface Next.js 15 (page unique + 5 API routes)
├── nocturna/              # L'agent Python autonome
│   ├── nocturna.py        # CLI : build / clone / algo / apk / scaffold / db / chat
│   ├── core/              # orchestrator, protocol, memory, sandbox, llm, database
│   ├── agents/            # 📐 Architecte · 💻 Développeur · 🧪 Testeur · 🔍 Relecteur
│   ├── tools/             # web (search/scrape), executor multi-langages, registry
│   ├── builders/          # scaffolds déterministes
│   └── templates/         # web_html, web_react, android_apk, flask_api, node_api, algorithm
└── workspace/             # projets générés + nocturna.db (non versionné)
```

## Déploiement Vercel

1. Bouton **Deploy with Vercel** ci-dessus (ou importer le repo sur vercel.com/new).
2. Variable d'environnement **obligatoire** :
   - `NOCTURNA_WORKSPACE` = `/tmp/nocturna-workspace` (filesystem Vercel éphémère)
3. Limitations serverless : les jobs LLM longs peuvent dépasser les limites d'exécution ;
   pour l'expérience complète (jobs longs, DB persistante), exécutez en local ou sur un VPS.

## Repos open-source sur lesquels Nocturna s'appuie

[xtekky/gpt4free](https://github.com/xtekky/gpt4free) ·
[stackblitz-labs/bolt.diy](https://github.com/stackblitz-labs/bolt.diy) ·
[firecrawl/open-lovable](https://github.com/firecrawl/open-lovable) ·
[Wei-Shaw/claude-relay-service](https://github.com/Wei-Shaw/claude-relay-service) ·
[ddgs](https://github.com/DeDAn/ddgs)

## ⚠️ Éthique

Respectez les CGU des sites scrapés et des providers gratuits. Usage éducatif et
productivité personnelle d'abord — pour la production, préféréz une clé API officielle.
