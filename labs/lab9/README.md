# LAB9 - Payment

Cette partie couvre les responsabilités du microservice Payment dans le sujet fourni.

## Autoscaling Kubernetes

Le service utilise HPA avec une cible CPU de 70 %, un minimum de 1 replica et un maximum de 6. Le déploiement réserve 200m CPU par Pod.

La consommation moyenne vaut 20 % pendant les heures normales (40m / 200m) et 90 % pendant la vente flash (180m / 200m). Avec trois replicas, la formule HPA donne ceil(3 * 20 / 70) = 1 et ceil(3 * 90 / 70) = 4. Les manifestes sont payment-resilience.yaml et hpa-payment.yaml.

## JWT

Auth signe un JWT HS256 avec sub, role, scope, iss, aud, iat et exp. Payment vérifie localement la signature, l'expiration, l'émetteur et l'audience lorsque JWT_STRICT=1. Cette vérification s'applique aussi aux requêtes qui contournent la Gateway.

Le client peut lire ses paiements avec payments:read et créer une capture avec payments:write. Les appels internes capture et refund exigent la clé interne. /health est public.

## OAuth 2.0 Accounting

Accounting utilise le flux client_credentials avec le scope payments:read. Le token autorise GET /api/partner/payments, qui expose les transactions financières en lecture seule. Sans token, avec un secret incorrect ou un scope différent, l'appel est refusé.

Commande de vérification

    $env:PAYMENTS_URL = "http://127.0.0.1:8085"
    node labs/lab9/test-oauth.mjs

## mTLS

Le canal choisi est Orders vers Payment pour une demande interne de remboursement. Payment exige un certificat client signé par la CA de l'équipe. Le client valide doit avoir OU=orders. Le test couvre le certificat approuvé, l'absence de certificat et un certificat signé par une autre CA.

    node labs/lab9/test-mtls.mjs

Les réponses et preuves sont enregistrées dans labs/lab9/preuves/.
