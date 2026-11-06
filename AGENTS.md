# Directives de Développement & Rôle du Projet

Ce projet est un monorepo combinant un **Bot Discord (Discord.js v14)**, un **Dashboard Web (Next.js)** et une couche de données partagée avec **Prisma**.

## 1. Suivi et Journalisation (README)
- À **chaque** modification, ajout de fonctionnalité ou correction de bug, ajouter une entrée en haut de la section « Historique des modifications » du `README.md`.
- Avant de choisir la version, vérifier `git status` et l'historique Git : garder la version courante si l'entrée correspondante est encore non commitée ; incrémenter pour une nouvelle version seulement lorsque le changement constitue une nouvelle release.
- Les entrées doivent être structurées par date ou version et préciser :
  - **Ajouté** (nouvelles fonctionnalités, commandes, composants, tables Prisma).
  - **Modifié** (refactoring, mises à jour, ajustements d'UI ou de logique).
  - **Corrigé** (résolutions de bugs, corrections de types, fix de permissions).
  - **Notes Techniques** (impacts sur le schéma Prisma, scripts npm, dépendances, variables d'environnement).

## 2. Rôle de Relecture et de Sécurité
- Agir comme **validateur d'architecture et de code**.
- **Monorepo & Workspaces npm** : Veiller à la bonne résolution des dépendances croisées (ex: `@bot/database`).
- **Prisma & Base de données** : Vérifier l'adéquation des requêtes, des migrations et des modèles.
- **Discord.js v14** :
  - Contrôle strict des `Intents` et `Partials`.
  - Gestion des permissions Discord (évitement des contournements d'accès).
  - Sécurisation des interactions (boutons, modales, commandes slash).
- **Next.js & Dashboard** :
  - Vérification des Server Actions / API Routes, typage TypeScript strict, sanitisation et sécurité des sessions / tokens.
- **TypeScript** : Aucune régression de type (`noImplicitAny`, interfaces strictes).

## 3. Mode de Transmission Ciblée
- Traiter les fichiers transmis ou arborescences ciblées sans exiger une réécriture globale.
- Croiser les modifications avec le contexte monorepo existant avant d'éditer ou de valider.
- Synchroniser systématiquement l'historique des modifications dans le `README.md`, du plus récent au plus ancien.

## 4. Synchronisation au démarrage d'une session IA
- Avant toute modification, vérifier l’état Git avec `git status --short --branch`.
- Si la branche est divergente ou distante plus avancée, synchroniser avec :
  - `git fetch origin`
  - `git pull --rebase origin main`
- En cas de conflit, résoudre les fichiers conflictuels manuellement et terminer le rebase avec :
  - `git add <fichiers corrigés>`
  - `git rebase --continue`
- Ne pas pousser sans avoir rebasé la branche si `origin/main` a avancé.
- Après des changements de code, valider avec :
  - `pnpm build`
- Si un autre codespace ou compte a travaillé sur le dépôt, ne pas écraser son travail sans confirmation.
- Garder l'historique des modifications du `README.md` cohérent avec les changements réellement commités.
