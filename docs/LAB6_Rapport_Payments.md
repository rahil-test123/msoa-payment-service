# LAB6 - Containerization of Microservices

**Partie individuelle : Payments · Rahil Msouhli**  
**Master Big Data & Data Science · Pr Zouheir BANOU**  
**Date : 3 décembre 2026**

Ce travail poursuit la plateforme e-commerce des LAB2 à LAB5. Le service attribué à Rahil est `payments`, port 8085. L'implémentation et les contrats existants sont conservés ; le LAB6 ajoute le packaging Docker, la configuration réseau, les volumes et la validation. Les paiements restent simulés. Les résultats réellement exécutés et les étapes à réaliser par les coéquipiers sont distingués dans `VALIDATION.md`.

## PART I - Analyse

### 1. Une machine virtuelle par microservice résoudrait-elle le déploiement ?

Partiellement. Une image de VM peut embarquer l'OS, Node.js et les dépendances, puis reproduire cet environnement sur un hyperviseur compatible. Cela réduit l'installation manuelle et isole les systèmes invités. Il faut toutefois toujours configurer les adresses, les secrets, les données et les échanges entre services. Multiplier les VM pour sept services et les composants d'infrastructure serait coûteux sur la machine limitée du sujet.

### 2. Quelles limites pour les ressources, le démarrage et la scalabilité ?

Chaque VM ajoute un noyau invité, des services système, une empreinte disque et une allocation de mémoire. Son démarrage inclut celui de l'OS. Ajouter une instance revient à dupliquer cette charge. La densité d'instances est donc limitée par la RAM et le stockage disponibles ; les mises à jour concernent aussi tous les OS invités. Aucun temps ou gain chiffré n'est annoncé sans mesure comparative.

### 3. Quelle alternative ?

Utiliser des conteneurs OCI exécutés par Docker : un processus par service, son runtime et ses dépendances dans une image, un réseau commun et des volumes séparés. Les conteneurs partagent le noyau Linux de l'hôte d'exécution, ce qui évite un OS invité par service. Sur Windows, Docker Desktop utilise lui-même un environnement Linux ; il n'y a toujours pas une VM complète par microservice. L'isolation repose sur les mécanismes du noyau et n'offre pas la même frontière qu'une VM indépendante. Docker Compose décrit le déploiement de cette démonstration sur une seule machine.

## PART II - Conteneurisation de Payments

### 4. Environnement d'exécution et image de base

**a.** Le service est écrit en JavaScript ESM (`.mjs`), avec Node.js **24 ou plus récent**. La version utilisée pour l'image est **24.14.0**, également disponible sur la machine de test. HTTP, `fetch`, les UUID et SQLite viennent de Node.js ; SQLite n'exige aucun serveur séparé. Les seules dépendances npm de production de Payments sont `amqplib@2.4.2` et `kafkajs@2.2.4`. Auth et Orders sont des dépendances fonctionnelles REST ; RabbitMQ et Kafka sont les transports du LAB4 ; Gateway et Registry portent le LAB5.

**b.** L'image officielle `node:24.14.0-bookworm-slim` fournit Node.js sur Debian Bookworm avec un environnement réduit. Elle évite les outils de développement de l'image complète, conserve un environnement glibc courant et fournit `node:sqlite`. Le tag de version rend le choix explicite ; le digest réellement construit est enregistré dans les preuves Docker. La réduction exacte dépend des images comparées et n'est pas inventée.

**c.** Instruction :

```dockerfile
FROM node:24.14.0-bookworm-slim
```

### 5. Fichiers applicatifs et contexte

**a.** Payments exige `backend/services/payments/index.mjs`, `backend/shared/runtime.mjs`, `backend/infrastructure/registration.mjs` et les trois modules `outbox.mjs`, `rabbitmq.mjs`, `kafka.mjs`. `package.json` et `package-lock.json` définissent les dépendances verrouillées. Le contrat OpenAPI est livré pour le développement et la vérification, sans être nécessaire au processus de production.

**b.** `.dockerignore` exclut Git, `node_modules` de l'hôte, les fichiers `.env`, les bases SQLite, les logs, les rapports, les tests, les anciens labs et les sources d'intégration. Cela évite de transporter des secrets ou des données locales et réduit le contexte. Les modules npm sont réinstallés pour Linux dans l'image.

**c.** Le répertoire est `/app` :

```dockerfile
WORKDIR /app
```

Les chemins relatifs du service restent ainsi compatibles avec le projet d'origine. `DATA_DIR=/app/data` sépare l'état persistant du code.

### 6. Dépendances et cache Docker

**a.** La commande de production est `npm ci --omit=dev --ignore-scripts`. `npm ci` respecte le lockfile. Les modules sélectionnés n'ont pas besoin de scripts d'installation ; les dépendances de test ne sont pas incluses.

**b.** On copie d'abord les manifestes et installe les dépendances, puis on copie le code. Une modification du service n'invalide donc pas la couche npm tant que les manifestes restent identiques.

**c.** Extrait du Dockerfile :

```dockerfile
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts && npm cache clean --force \
    && mkdir -p /app/data && chown node:node /app/data
COPY --chown=node:node backend/services/payments/ ./backend/services/payments/
COPY --chown=node:node backend/shared/ ./backend/shared/
COPY --chown=node:node backend/communication/ ./backend/communication/
COPY --chown=node:node backend/infrastructure/registration.mjs ./backend/infrastructure/registration.mjs
```

### 7. Exécution et exposition du port

**a.** Le port HTTP Payments hérité est **8085**. Le serveur doit écouter sur `0.0.0.0` dans le conteneur pour accepter les connexions réseau.

**b.** Le processus s'exécute sous l'utilisateur non privilégié `node`. La forme JSON du `CMD` transmet les signaux directement au processus Node.js.

```dockerfile
ENV NODE_ENV=production HOST=0.0.0.0 PORT=8085 DATA_DIR=/app/data
USER node
EXPOSE 8085
CMD ["node", "backend/services/payments/index.mjs"]
```

**c.** `EXPOSE` documente un port ; il ne le publie pas sur la machine hôte. Un accès direct pour la démonstration utilise `-p 127.0.0.1:8085:8085`. Dans la stack complète, Payments reste interne et le client passe par le Gateway.

### 8. Optimisation et multi-stage

**a.** Payments utilise du JavaScript directement interprété ; il n'a ni compilation TypeScript, ni bundling frontend, ni binaire à produire. `node:sqlite` est déjà fourni par Node.js.

**b.** Un étage de compilation supplémentaire n'apporterait pas de réduction utile ici. Le Dockerfile individuel reste à un seul étage : base slim, dépendances de production, cache npm supprimé et copies ciblées. Le Dockerfile d'intégration de l'équipe utilise plusieurs **cibles** pour produire une image par composant ; ces cibles servent à partager une configuration, pas à prétendre compiler Payments.

### 9. Construction, lancement et validation

**a.** Depuis la racine :

```sh
docker build -t rahil0212/msoa-payments:1.0.0 .
```

**b.** Générer `.env` avec `npm run setup`, puis tester un conteneur isolé :

```sh
docker run -d --name payments --env-file .env -e DATA_DIR=/app/data -e LAB4=0 -p 127.0.0.1:8085:8085 -v msoa-payments-data:/app/data rahil0212/msoa-payments:1.0.0
curl http://127.0.0.1:8085/health
```

`LAB4=0` est réservé à ce démarrage isolé. La stack complète active `LAB4=1`. Un parcours métier autonome doit fournir des URL Auth/Orders accessibles depuis le conteneur, et non les adresses loopback de l'hôte.

**c.** Les routes conservées sont :

| Méthode et chemin | Fonction |
| --- | --- |
| `GET /health` | État du processus sans dépendance externe. |
| `GET /api/payments` | Paiements du client connecté. |
| `POST /api/payments` | Paiement CARD/CASH, montant issu d'Orders. |
| `GET /api/payments/order/{orderId}` | Paiement d'une commande appartenant au client. |
| `POST /internal/payments/{orderId}/capture` | Capture interne protégée. |
| `POST /internal/payments/{orderId}/refund` | Remboursement interne protégé. |

`npm test` vérifie les routes, les accès, l'idempotence et la reprise avec des doublures HTTP. `npm run test:container` réexécute le scénario dans l'image Docker et recrée le conteneur en conservant son volume. `npm run test:compose` teste les vrais services et transports. Le contrat hérité garde HTTP 200 pour les succès, y compris la création, afin de préserver les clients existants.

## PART III - Déploiement avec Docker Compose

### 10. Publication et architecture

**a.** Le compte Docker Hub fourni est **rahil0212**. La référence versionnée est `rahil0212/msoa-payments:1.0.0` :

```sh
docker login -u rahil0212
docker push rahil0212/msoa-payments:1.0.0
```

Le `docker build -t` de la question 9 crée déjà ce tag. Si une image a d'abord reçu le nom local `msoa-payments:1.0.0`, utiliser `docker tag msoa-payments:1.0.0 rahil0212/msoa-payments:1.0.0` avant le push. Un coéquipier récupère l'image avec :

```sh
docker pull rahil0212/msoa-payments:1.0.0
```

La publication effective et le digest doivent être vérifiés ; le test d'un coéquipier sur une autre machine doit être fourni par ce coéquipier. Un succès sur cette machine ne constitue pas sa preuve.

**b.** Les composants requis sont Auth, Catalog, Inventory, Orders, Payments, Shipping, Analytics, Gateway, Registry, RabbitMQ et Kafka. Les sept services métier/analytique conservent leur propre état. Le registre est applicatif, distinct du DNS Docker.

`compose.yaml` référence uniquement des **images**. Payments utilise la référence ci-dessus ; RabbitMQ et Kafka utilisent leurs images officielles. Les variables `AUTH_IMAGE`, `CATALOG_IMAGE`, `INVENTORY_IMAGE`, `ORDERS_IMAGE`, `SHIPPING_IMAGE`, `ANALYTICS_IMAGE`, `GATEWAY_IMAGE`, `REGISTRY_IMAGE` doivent recevoir les tags réellement publiés par l'équipe. Les valeurs `*:lab6-local` servent uniquement à la validation locale et ne prouvent pas une publication. `compose.build.yaml` permet de construire les sources de référence pour nos tests ; il n'est pas nécessaire sur la machine de déploiement sans sources.

### 11. Réseau et ports

**a.** `localhost` désigne le conteneur qui l'utilise. Payments contacte `rabbitmq:5672`, `kafka:9092`, `registry:8079` et `gateway:8080` sur le réseau `backend`. Orders utilise `inventory:50051` pour gRPC ; Inventory écoute sur `0.0.0.0:50051`. Kafka annonce `kafka:9092` aux clients, car ses métadonnées doivent aussi fournir une adresse joignable. Payments annonce `ADVERTISE_HOST=payments` au registre. Tous les services écoutent sur `0.0.0.0` dans leur conteneur.

**b.** Le Gateway est le seul point d'entrée du client : le port hôte est `127.0.0.1:8080` par défaut. La liaison loopback convient à la démonstration locale ; un serveur distant peut publier l'interface voulue après configuration de son accès. Les ports 8081 à 8087, 8079, 50051, 5672 et 9092 restent internes. La console RabbitMQ n'a pas besoin d'être publiée pour les commandes `docker compose exec`. Le frontend du groupe peut conserver son URL Gateway.

### 12. Persistance

**a.** Il faut conserver `payments.sqlite` et les fichiers WAL associés, car ils contiennent les captures, les remboursements et l'outbox non expédiée. Les autres bases métier, les projections Analytics, les messages durables RabbitMQ et les segments/offsets Kafka doivent aussi survivre à la suppression des conteneurs. Le registre se reconstruit à partir des réinscriptions ; il n'a pas besoin d'un volume dans ce prototype.

**b.** `payments-data:/app/data` monte un volume nommé distinct. Les autres services ont chacun leur volume ; RabbitMQ monte `/var/lib/rabbitmq` et Kafka `/var/lib/kafka/data`. Le nom réseau de RabbitMQ est stable, ce qui préserve son identité avec ses données. Le répertoire de données de l'image appartient à `node`, permettant l'initialisation d'un volume nommé neuf sans exécuter le service comme root. Un bind mount existant nécessite des permissions adaptées sur l'hôte.

`docker compose down` conserve ces volumes. `down -v` les supprime et ne doit pas être utilisé pour préserver les paiements. Un volume permet la persistance, mais ne remplace ni la sauvegarde, ni la réplication. Le TP utilise une instance d'écriture par base SQLite.

### 13. Déploiement et validation globale

**a.** Après avoir renseigné `.env` :

```sh
docker compose config --quiet
```

**b.** Après publication de toutes les images, une commande suffit à les récupérer et lancer l'architecture :

```sh
docker compose up -d --pull always --wait
```

Le déploiement utilise `compose.yaml` seul. Il exige les images publiées des coéquipiers et une clé interne commune. Pour les tests locaux avant ces publications, construire les images avec le complément `compose.build.yaml` puis lancer `docker compose up -d --wait`, sans imposer un téléchargement de tags locaux.

**c.** Le scénario de validation complète contrôle le routage Gateway/Registry, le checkout avec gRPC et le refus de stock insuffisant, le paiement idempotent pendant l'arrêt de Shipping, le message RabbitMQ en attente, la reprise après retour de Shipping, la persistance après recréation de Payments, les trois événements Kafka, la reconstruction Analytics par un nouveau groupe et le filtrage desktop/mobile hérité du LAB5. La collection Postman complète le scénario avec une annulation et un remboursement.

Les preuves se trouvent sous `evidence/`. Elles distinguent le service isolé des vrais échanges dans Docker. Les étapes Docker Hub et machine d'un coéquipier sont consignées selon leur état réel dans `VALIDATION.md`.

## Références

- Sujet du professeur : `LAB6 - CONTAINERIZATION OF MICROSERVICES.pdf`, fourni le 3 décembre 2026 ; empreinte dans `PROVENANCE.json`.
- Sources LAB2, LAB3, LAB4 et archive LAB5 : références et commits dans `PROVENANCE.json`.
- [Docker : bonnes pratiques de construction](https://docs.docker.com/build/building/best-practices/).
- [Docker Compose : réseau](https://docs.docker.com/compose/how-tos/networking/).
- [Docker Compose : démarrage et healthchecks](https://docs.docker.com/compose/how-tos/startup-order/).
- [Node.js 24 : module SQLite](https://nodejs.org/docs/latest-v24.x/api/sqlite.html).
