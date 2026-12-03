# Collection Payments

Importer `Payments.postman_collection.json` et `Local.postman_environment.json` dans Postman. La collection passe par le Gateway et prépare sa propre session et sa commande avant de tester Payments. Par défaut `baseUrl` vaut `http://127.0.0.1:8080` ; utiliser le port `18080` pour le projet de test.

Elle effectue un paiement simulé, le relit, vérifie l'idempotence, annule la commande et constate le remboursement. Elle consomme puis restitue une unité du stock de démonstration. Les routes Auth/Orders ne sont incluses que pour préparer et terminer le scénario Payments.
