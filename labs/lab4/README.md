# LAB4 - Payments / Rahil Msouhli

Outbox transactionnelle, publisher RabbitMQ vers Shipping et événements Kafka.

Extraction attribuée du projet de groupe ; voir `../../PROVENANCE.json`. Le sujet original de ce lab n'était pas joint.

## Lancer indépendamment

Prérequis : Node.js 24+. Depuis ce dossier :

```sh
npm ci
node --env-file=../../.env backend/services/payments/index.mjs
```

Créer auparavant la configuration depuis la racine avec `npm run setup`. Adapter Auth et Orders aux interlocuteurs du groupe et partager la même clé interne. Les LAB4/LAB5 requièrent `LAB4=1` pour les transports ; LAB5 utilise `REGISTRY_URL` et `GATEWAY_INTERNAL_URL` si définis. `/health` reste accessible sans les autres services.

La racine du dépôt contient la version courante conteneurisée du LAB6. Les snapshots ne sont pas modifiés pour simuler une évolution de code absente des sources.
