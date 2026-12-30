# Réponses Payment du LAB9

## 1 à 3 - Charge et HPA

HPA est adapté à une variation de CPU qui suit la vente flash. VPA peut modifier les ressources d'un Pod et provoquer des redémarrages. La cible HPA est 70 %.

La demande moyenne est de 20 % en heures normales et 90 % pendant la vente flash. En partant de trois Pods, le calcul HPA est ceil(replicas * utilisation / cible). Il donne 1 Pod en heures normales après la borne minimale et 4 Pods pendant la vente flash. La limite maximale est 6.

## 4 à 7 - JWT

GET /health est public. GET /api/payments et GET /api/payments/order/{id} sont réservés au client propriétaire avec payments:read. POST /api/payments exige payments:write. Les routes internes capture et refund exigent l'authentification interne.

Les claims utilisés sont sub, role, scope, iss, aud, iat et exp. Le token est valide une heure. Payment vérifie la signature HS256, l'expiration, l'émetteur et l'audience. Chaque microservice valide le JWT localement pour que le contournement de la Gateway reste protégé.

Les scénarios de vérification sont sans token, token invalide ou expiré, scope insuffisant et token valide. Les réponses attendues sont 401, 401, 403 et 200.

## 8 à 10 - mTLS

Le canal sélectionné est Orders vers Payment pour refund. Le serveur Payment présente un certificat signé par la CA de l'équipe. Orders présente son certificat client signé par la même CA. Payment exige OU=orders. Un certificat valide est accepté. Une connexion sans certificat ou signée par une autre CA échoue pendant la négociation TLS.

## 11 et 12 - OAuth Accounting

Le client est Accounting et le propriétaire est Payment. La ressource est l'ensemble des transactions de paiement en lecture seule. Le scope est payments:read. Le flux client_credentials ne crée pas de session utilisateur. Accounting peut appeler GET /api/partner/payments. Un token absent ou un scope non autorisé est rejeté.
