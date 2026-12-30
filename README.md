# MSOA E-commerce - Payment Service

Dépôt individuel de Rahil Msouhli pour le microservice Payment.

Ce dépôt contient uniquement le code et les livrables du microservice Payment. Le Gateway et les configurations communes de l'équipe sont remis par le team leader dans un dépôt séparé.

## Code et image

- GitHub : https://github.com/rahil-test123/msoa-payment-service
- Image Docker : https://hub.docker.com/r/rahil0212/msoa-payments
- Image recommandée pour la remise : rahil0212/msoa-payments:lab9

## Démarrage autonome

Prérequis : Node.js 24+, npm et Docker.

    npm ci
    npm run setup
    npm start

Vérification :

    curl http://127.0.0.1:8085/health

## Construire l'image Payment

    docker build -t rahil0212/msoa-payments:lab9 .
    docker run -d --name payments-lab9 --env-file .env -e DATA_DIR=/app/data -p 127.0.0.1:8085:8085 -v payments-lab9-data:/app/data rahil0212/msoa-payments:lab9
    docker push rahil0212/msoa-payments:lab9

## Tests

    npm test
    node labs/lab9/test-hpa.mjs
    node labs/lab9/test-jwt.mjs
    node labs/lab9/test-oauth.mjs
    node labs/lab9/test-mtls.mjs

Les preuves du LAB9 se trouvent dans labs/lab9/preuves/. Les commandes à présenter sont dans labs/lab9/DEMO.txt.

## Labs couverts

- LAB2 à LAB5 : service Payment, REST, outbox et messages.
- LAB6 : Docker et tests du service Payment.
- LAB7 : déploiement Kubernetes de Payment.
- LAB8 : PostgreSQL, Saga et CQRS.
- LAB9 : HPA, JWT, OAuth Accounting et mTLS.
