# MSOA E-commerce - Payments

**Rahil Msouhli · Master Big Data & Data Science · Pr Zouheir BANOU**

Dépôt individuel du microservice **Payments** : paiement et remboursement simulés, contrats REST, publication RabbitMQ, événements Kafka, inscription au registre du LAB5 et conteneurisation du LAB6.

| Lab | Livrable Payments |
| --- | --- |
| [LAB2](labs/lab2/) | Service indépendant, SQLite et coordination REST avec Auth/Orders. |
| [LAB3](labs/lab3/) | Contrat OpenAPI, service compatible et collection [Postman](postman/). |
| [LAB4](labs/lab4/) | Publisher RabbitMQ, outbox transactionnelle et événements Kafka. |
| [LAB5](labs/lab5/) | Inscription, heartbeats, adresse annoncée et routage par Gateway. |
| [LAB6](docs/LAB6_Rapport_Payments.md) | Service courant à la racine, Dockerfile, Compose, persistance, tests et réponses aux questions 1 à 13. |
| [LAB7](labs/lab7/) | Payments sur Kubernetes, trois répliques, équilibrage NGINX, tests REST et [preuves de reprise après panne](labs/lab7/evidence/). |
| [LAB8](labs/lab8/) | PostgreSQL, migration SQLite, Saga, Kafka, CQRS et [preuves](labs/lab8/preuves/). |
| [LAB9](labs/lab9/) | HPA, JWT local, OAuth Accounting, mTLS et [preuves](labs/lab9/preuves/). |

Les versions des LAB2 à LAB5 sont des extractions des sources fournies. Les consignes originales des LAB2 à LAB5 n'étaient pas jointes : les explications décrivent le code récupéré. Le LAB6 est réalisé à partir du sujet joint. Les fichiers communs restent attribués au groupe ; les autres services dans [integration/](integration/README.md) servent aux essais d'intégration.

## Lancer Payments avec Node.js

Prérequis : Node.js **24+**, npm. SQLite est fourni par `node:sqlite`.

```sh
npm ci
npm run setup
npm start
```

Vérification : `curl http://127.0.0.1:8085/health`. Le service démarre seul ; le parcours de paiement nécessite Auth et Orders. Adapter leurs URL dans `.env` et partager la même `INTERNAL_KEY`. Avec `LAB4=1`, RabbitMQ et Kafka sont utilisés ; une panne des brokers laisse les messages dans SQLite pour une nouvelle tentative. Pour utiliser le Gateway du groupe, définir aussi `REGISTRY_URL`, `GATEWAY_INTERNAL_URL` et une `ADVERTISE_HOST` joignable.

## LAB6 : construire et lancer le conteneur Payments

```sh
docker build -t rahil0212/msoa-payments:1.0.0 .
docker run -d --name payments --env-file .env -e DATA_DIR=/app/data -e LAB4=0 -p 127.0.0.1:8085:8085 -v msoa-payments-data:/app/data rahil0212/msoa-payments:1.0.0
```

Cette commande autonome vérifie le démarrage. Pour les parcours métier, les adresses `.env` doivent être joignables depuis le conteneur : utiliser les noms DNS sur un réseau Docker commun ou `host.docker.internal` pour des services lancés sur l'hôte Docker Desktop. `127.0.0.1` dans un conteneur désigne ce conteneur. Compose ci-dessous fournit toutes les adresses correctes et active RabbitMQ/Kafka.

## LAB6 : architecture complète en local

```sh
npm run setup
docker compose -f compose.yaml -f compose.build.yaml build
docker compose up -d --wait
```

Le fichier `compose.build.yaml` est un complément facultatif pour construire les images de référence de l'équipe et tester sans attendre les images des coéquipiers. Le fichier de déploiement **`compose.yaml` contient uniquement `image`, sans `build`**. Seul le Gateway est publié sur `http://127.0.0.1:8080` ; les autres ports restent dans le réseau Docker. Le frontend du groupe peut utiliser ce Gateway ; il n'est pas dupliqué dans cette partie individuelle.

## Publier et déployer sans échange de sources

```sh
docker login -u rahil0212
docker push rahil0212/msoa-payments:1.0.0
```

Reporter les références réellement publiées par les coéquipiers dans les variables `AUTH_IMAGE`, `ORDERS_IMAGE`, etc. de `.env`. Les valeurs `*:lab6-local` sont des tags de validation locale, pas des images prétendument publiées. Partager seulement `compose.yaml` et la configuration de déploiement, puis sur la machine cible :

```sh
docker compose config --quiet
docker compose up -d --pull always --wait
```

Un coéquipier doit également exécuter `docker pull rahil0212/msoa-payments:1.0.0`. Son essai sur sa propre machine doit être constaté par lui. Voir [le suivi de validation](docs/VALIDATION.md) pour distinguer les tests réalisés des étapes externes restantes.

## Vérifications reproductibles

```sh
npm test
npm run test:labs
npm run test:container
```

Le test isolé utilise des doublures HTTP Auth/Orders/Registry et des brokers volontairement injoignables pour vérifier l'outbox. Le test Docker recrée le conteneur et contrôle son volume. Pour tester les vrais services, les brokers et le Gateway sur un projet isolé :

```sh
docker compose -p msoa-payments-lab6-test -f compose.yaml -f compose.build.yaml build
```

Sous PowerShell :

```powershell
$env:GATEWAY_HOST_PORT='18080'
docker compose -p msoa-payments-lab6-test -f compose.yaml up -d --wait
npm run test:compose
docker compose -p msoa-payments-lab6-test -f compose.yaml down
```

Sous un shell POSIX, préfixer la commande `up` par `GATEWAY_HOST_PORT=18080`. Le test arrête temporairement Shipping et recrée Payments dans **ce projet de test uniquement**. `down` conserve les volumes. Ne pas ajouter `-v` si l'on veut conserver les données.

## À présenter au professeur

1. [LAB4 : rôle de Rahil et scénario RabbitMQ](docs/LAB4_Payments.md).
2. [LAB5 : inscription et parcours par Gateway](docs/LAB5_Payments.md).
3. [LAB6 : réponses et commandes](docs/LAB6_Rapport_Payments.md), aussi en [PDF prêt à remettre](output/pdf/LAB6_Payments_Rahil_Msouhli.pdf).
4. [Résultats exécutés](evidence/) et [contrat Payments](contracts/payments.openapi.json).

Les paiements restent simulés. Chaque service conserve sa propre base SQLite et fonctionne avec une seule instance d'écriture dans cette démonstration. La provenance exacte des extractions et leurs empreintes sont dans [PROVENANCE.json](PROVENANCE.json).
