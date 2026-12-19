# Payment — preuves du Lab 8

Les essais du 19 décembre 2026 utilisent les services Docker de l’application et des paiements simulés. Le total du tableau de bord est cumulatif. Il inclut l’historique importé et les commandes des essais précédents. Les horodatages JSON sont en UTC.

| Vérification | Résultat observé | Fichiers |
|---|---|---|
| Migration initiale du 17 décembre | 5 paiements transférés puis relus à l’identique | [Import SQLite](migration.json) |
| Nouveau contrôle du 19 décembre | 5 lignes identiques, aucun doublon | [Deux passages](migration-replay.json) |
| API Payment | 13 contrôles réussis, dont l’accès client et les paiements CARD et CASH | [Tests d’intégration](tests.json) |
| Concurrence | 8 appels sur la même commande, un seul identifiant de paiement | [Détail des appels](tests.json) |
| Compensation | Adresse rejetée, annulation demandée à Orders, remboursement et rétablissement du stock à 12 | [Parcours testé](../test.mjs) |
| Kafka indisponible | Même événement conservé après recréation de PostgreSQL, puis projeté une fois | [Reprise et empreintes](reprise.json) |
| Données et événements | Comparaison des écritures et de la projection après les tests | [PostgreSQL](postgres.txt), [Kafka](kafka.json), [modèle de lecture](projection.txt), [réponse REST](dashboard.json) |
| Compatibilité des anciens labs | 10 contrôles SQLite réussis avec services simulés | [Régression](regression-sqlite.json) |
| Environnement | 14 conteneurs en bonne santé à la fin de la campagne | [État Docker](containers.txt) |

## Lecture des résultats

Pendant le scénario CARD, le montant net passe de 0 à 8 499. Après les compensations, il revient à 0. Le test vérifie le montant du paiement, son statut, la libération du stock et la réception des événements. Les remboursements conservent l’historique.

Pour la panne, comparer les valeurs `oldDb` et `newDb` dans le fichier de reprise. Les deux conteneurs sont différents. Les empreintes `initial.sha256` et `restored.sha256` sont identiques. L’identifiant `initial.pending` permet de retrouver l’événement dans le relevé Kafka issu du consommateur Analytics.

Le [bilan HTML](bilan.html) s’ouvre localement dans un navigateur. Les [commandes de démonstration](../DEMO.txt) permettent de reproduire les vérifications.
