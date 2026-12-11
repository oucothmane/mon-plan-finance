# Mon Plan Finance

App perso minimaliste (web, installable sur iPhone, marche hors ligne) : https://oucothmane.github.io/mon-plan-finance/

Même famille que Mon Plan Santé : mêmes polices, mêmes cartes, mêmes onglets. Le vert est la couleur de la finance.

## Parcours en 3 onglets

1. **Dépenses** *(Ce mois)* :
   - **Reste à dépenser ce mois** en grand, avec jauge et budget quotidien.
   - **Ajout en 1 geste** : tape le montant, une note facultative si tu veux, et touche le poste (*Courses*, *Sorties*…).
   - **Jauges par poste** : touche un poste pour corriger son total ou le remettre à zéro.
   - **Historique & archives** (repliés en bas) : liste tes dépenses saisies avec suppression en un clic et archives des mois précédents.

2. **Budget** *(Mon mois type)* :
   - **Résumé direct** : `Entrées − Sorties = Balance` (objectif : balance toujours à `0 €`).
   - **Dépenses du quotidien** : les postes suivis au jour le jour dans l'onglet *Dépenses*.
   - **Charges fixes** : loyer, factures, abonnements…
   - **Épargne** : montants mis de côté chaque mois.
   - **Revenus** : salaire, primes…

3. **Réglages** :
   - Apparence (Auto, Clair, Sombre), sauvegarde (Exporter / Importer) et remise à zéro.

## Fichiers

- `index.html` : structure HTML des 3 onglets
- `styles.css` : design minimaliste clair/sombre
- `app.js` : logique de l'application
- `sw.js` : service worker (mode hors ligne)
