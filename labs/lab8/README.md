# LAB 8 — Gestion des données de Payment

**Rahil Msouhli** — Master Big Data & Data Science, architecture orientée microservices

Payment assure la capture et le remboursement simulés des commandes. La pile du Lab 8 utilise PostgreSQL 16 pour les écritures et une seconde base PostgreSQL pour les statistiques. Les services Auth, Catalog, Inventory, Orders et Shipping du groupe sont réutilisés pour les tests sans modifier leur code.

[Bilan des preuves](preuves/) / [Commandes de démonstration](DEMO.txt) / [Résultats des tests](preuves/tests.json) / [Migration](preuves/migration.json) / [Reprise](preuves/reprise.json)

```mermaid
flowchart LR
  C[Client] --> G[Gateway]
  G --> P[Payment]
  G --> O[Orders]
  P -->|PAY| O
  O -->|capture ou refund| P
  O -->|réserver ou libérer| I[Inventory]
  O -->|annuler| S[Shipping]
  P -->|transaction| B[(PostgreSQL payments et outbox)]
  P -->|shipment.prepare| R[RabbitMQ]
  R --> S
  P --> K[Kafka]
  O --> K
  S --> K
  K --> D[Consommateur CQRS]
  D --> L[(PostgreSQL dashboard)]
  A[API du tableau de bord] --> L
```

## Choix de la base de données

**Q1. Quelle stratégie de réplication ?** Je choisis un seul serveur principal (Single-Leader) pour ordonner les écritures. Toutes les instances de Payment doivent consulter la même base. Une contrainte unique sur `order_id` et un verrou transactionnel par commande empêchent deux requêtes concurrentes de créer deux paiements. Plusieurs serveurs acceptant indépendamment des écritures rendraient les conflits de montant ou d’état plus difficiles à résoudre.

**Q2. Synchrone ou asynchrone ?** Pour un déploiement répliqué, je préconise une réplique synchrone. Le principal attendrait la confirmation d’écriture durable de la réplique. Cela augmente la latence et peut bloquer les validations quand la réplique est indisponible. Les statistiques peuvent attendre la livraison asynchrone des événements. Le TP exécute une instance PostgreSQL par base. La seconde base sert aux lectures CQRS et ne constitue pas une réplique.

**Q3. Quelle cohérence ?** La capture, le contrôle des doublons et le remboursement nécessitent une cohérence forte. Un remboursement déjà validé reste définitif. Le nombre de ventes et le montant net peuvent être momentanément en retard. Le test de panne vérifie ce décalage puis le rattrapage.

**Q4. Quel choix en cas de partition réseau ?** Je privilégie la cohérence (CP) pour les opérations monétaires. Si Payment perd l’accès à la source d’autorité après une demande, il ne confirme pas un nouveau débit à partir d’une copie potentiellement périmée. Orders peut renvoyer le même identifiant de commande. Un résultat incertain doit être vérifié avant de poursuivre.

**Q5. Pourquoi PostgreSQL ?** Les transactions ACID associent une écriture métier et ses événements. Le type NUMERIC(14,2) stocke les montants à deux décimales et les contraintes limitent les méthodes et les états. MongoDB conviendrait aux documents plus variables. Cassandra privilégie d’autres profils d’accès, tandis que les transactions distribuées de CockroachDB dépassent le besoin d’un service local. PostgreSQL impose de gérer sauvegardes, bascule et capacité du serveur principal. Un volume persistant ne remplace pas une sauvegarde.

## Déploiement et migration

**Q6. Docker.** [L’extension Compose](compose.yaml) complète la pile existante. Le projet isolé `msoa-payment-lab8` possède deux volumes, `payment-pg` et `dashboard-pg`. Les serveurs PostgreSQL ne publient aucun port sur l’hôte. Les variables sensibles sont générées dans un fichier local ignoré par Git. L’instance préparatoire `tp-postgres` et le cluster du Lab 7 restent séparés.

**Q7. SQLite vers PostgreSQL.** [La sauvegarde](snapshot.mjs) utilise l’API de sauvegarde SQLite en lecture seule sur le déploiement Kubernetes `lab7-payments/payments`, y compris les écritures du journal WAL. [L’import](import.mjs) contrôle l’intégrité, exige une outbox source vide et compare les documents aux lignes relues dans une transaction. Toute divergence annule le lot. Un événement `payment.imported` initialise la projection sans redébiter ni commander une livraison. Cinq lignes ont été transférées et vérifiées. Le second passage a inséré zéro ligne. La copie SQLite privée est exclue de Git. Pour une bascule définitive, suspendre les écritures sur l’ancienne application le temps de reprendre la dernière sauvegarde et de changer le routage.

**Q8. Accès aux données.** [Le routeur](../../backend/services/payments/index.mjs) conserve les endpoints et délègue le stockage à [PostgreSQL](../../backend/services/payments/lab8/store.mjs) quand `PAYMENT_STORE=postgres`. SQLite reste disponible pour les labs précédents. Le [schéma](../../backend/services/payments/lab8/schema.sql) conserve id, orderId, userId, amount, method, status et createdAt. Les valeurs proviennent de la commande détenue par Orders.

| Route | Fonction |
|---|---|
| GET /api/payments | Lister les paiements du client authentifié |
| GET /api/payments/order/{id} | Vérifier la propriété de la commande puis lire son paiement |
| POST /api/payments | Faire valider la commande et le moyen CARD ou CASH par le parcours Orders |
| POST /internal/payments/{id}/capture | Enregistrer le paiement avec la clé interne |
| POST /internal/payments/{id}/refund | Compenser la capture avec la clé interne |

## Transactions distribuées

**Q9. Que se passe-t-il si une étape échoue ?** Chaque service valide sa propre opération. Une erreur de livraison laisse donc le stock réservé et le paiement encaissé tant que les compensations ne sont pas exécutées.

| Service | Transaction locale | Compensation |
|---|---|---|
| Orders | Créer la commande, puis enregistrer PAID | Passer par CANCELLING et terminer en CANCELLED |
| Inventory | Réserver le stock | Libérer la réservation |
| Payment | Créer SUCCESS et les messages à publier | Passer à REFUNDED et publier le remboursement |
| Shipping | Préparer l’expédition | Annuler avant expédition |

**Q10. Pourquoi une Saga orchestrée ?** Orders connaît la commande et pilote l’annulation. Il peut relancer une étape interrompue. La préparation de la livraison conserve le transport asynchrone RabbitMQ du groupe. Kafka alimente les lectures. Cette séparation limite les dépendances entre le suivi statistique et les décisions d’annulation.

**Q11. Contribution de Payment.** La capture répétée à données identiques retourne le paiement initial. Un montant différent produit HTTP 409. Si l’annulation arrive avant la capture, une trace d’annulation bloque le débit tardif. Le remboursement répété ne crée aucun second événement. En cas de paiement refusé avant capture, Orders peut libérer la réservation sans débit à compenser.

Le [test d’intégration](test.mjs) provoque un rejet HTTP 400 pour une adresse incompatible, puis le client de test demande l’annulation à Orders. [Orders](../../integration/team/backend/services/orders/index.mjs) annule la préparation, appelle le remboursement, libère le stock puis clôt la commande. La détection automatique d’une panne définitive de transport reste du ressort du coordinateur de l’équipe. Aucun prestataire bancaire réel n’est appelé.

## CQRS et Kafka

**Q12. Pourquoi un modèle de lecture ?** Des requêtes directes sur les bases voisines lieraient le tableau de bord aux schémas privés et ajouteraient de la charge aux paiements. CQRS sépare les écritures des statistiques. La projection contient le nombre de commandes, annulations, livraisons, paiements et remboursements ainsi que les montants brut, remboursé et net. Le net correspond aux paiements toujours en SUCCESS.

**Q13. Quelles opérations publient un événement ?** L’insertion émet `payment.captured`, le remboursement `payment.refunded` et la migration `payment.imported`. Les paiements sont conservés pour audit, sans suppression physique dans l’API. Un rejet sans écriture ne change pas les agrégats. La transaction enregistre l’événement dans l’outbox. Un processus réessaie après panne et retire le message après accusé du courtier. Les événements Kafka du topic `msoa.business-events.v1` sont partitionnés par commande.

**Q14. Comment interroger les agrégats ?** Le [consommateur](../../backend/services/payments/lab8/dashboard.mjs) traite les événements de Payment, Orders et Shipping. Il enregistre l’identifiant unique de l’événement et la projection dans la même transaction. L’API protégée `GET /api/dashboard/payments` sur le port local 18890 lit uniquement la base `dashboard`. Le script `node labs/lab8/helpers.mjs` l’interroge sans afficher la clé interne.

## Reproduction

Depuis la racine du dépôt avec Node.js 24.14+, Docker Desktop et Compose prenant en charge `!override`, exécuter les commandes suivantes.

```powershell
npm ci
node labs/lab8/dc.mjs build payments
node labs/lab8/dc.mjs up -d --wait
```

Les images locales de l’équipe sont celles du Lab 6. Sur une machine qui ne les possède pas, les construire avant le démarrage avec la commande suivante.

```powershell
node labs/lab8/dc.mjs -f compose.build.yaml build auth catalog inventory orders shipping analytics registry gateway
```

Sur un nouveau poste, les tests fonctionnent aussi sur une base vide. Pour reproduire la migration, fournir une sauvegarde SQLite au format du Lab 7 avec `node labs/lab8/import.mjs chemin/vers/payments.sqlite`. Les fichiers de données locaux sont exclus du dépôt. Sur le poste du TP, la copie est déjà présente et le chemin peut être omis. La commande `node labs/lab8/snapshot.mjs` crée une copie locale depuis le Lab 7 si aucune copie n’existe. Conserver le fichier `labs/lab8/.env` pour réutiliser les volumes.

```powershell
node labs/lab8/import.mjs
node labs/lab8/helpers.mjs
node labs/lab8/test.mjs
node labs/lab8/recovery.mjs
node labs/lab8/report.mjs
```

La commande `report.mjs` contrôle les preuves du poste de démonstration et rafraîchit les sorties SQL, Kafka et HTML. Les totaux incluent les essais précédents. Attendre la synchronisation des données importées avant les tests. Les tests créent puis remboursent des commandes de démonstration. Exécuter les suites séparément, sans autre activité dans la pile. Le test de reprise arrête temporairement Kafka et Payment du Lab 8 et recrée seulement son conteneur PostgreSQL en réutilisant le volume. Les résultats horodatés sont enregistrés dans [preuves](preuves/). Pour arrêter la pile sans effacer les volumes, utiliser `node labs/lab8/dc.mjs stop`.
