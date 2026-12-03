# LAB5 - Payments avec API Gateway et Service Discovery

**Responsable : Rahil Msouhli.** Source : archive LAB5 fournie par l'utilisateur.

## Partie Payments

Au démarrage, `serve('payments', ...)` appelle `registerService` avec le nom logique `payments`, le port réel et une adresse annoncée. `POST /registry/services` enregistre l'instance ; des `PUT` renouvellent son bail. `DELETE` la retire lors d'un arrêt gracieux et l'expiration du bail retire une instance morte. `X-Internal-Key` protège le registre ; un identifiant de bail empêche un ancien processus de renouveler le bail d'un nouveau.

La route publique `/api/payments` reste identique. Le client contacte le Gateway, qui cherche le service logique `payments` dans le registre et transmet la requête à une instance active. Les appels Payments → Auth/Orders passent par `GATEWAY_INTERNAL_URL + /_services/{service}` lorsque cette variable est définie. Le Gateway réserve ces routes internes aux services authentifiés avec la clé commune.

## Paramètres à expliquer

| Variable | Dans Compose | Rôle |
| --- | --- | --- |
| `HOST` | `0.0.0.0` | Accepter les connexions arrivant sur l'interface réseau du conteneur. |
| `PORT` | `8085` | Port HTTP interne de Payments. |
| `ADVERTISE_HOST` | `payments` | Adresse DNS annoncée, joignable par le Gateway. |
| `REGISTRY_URL` | `http://registry:8079` | Inscription et heartbeats. |
| `GATEWAY_INTERNAL_URL` | `http://gateway:8080` | Résolution des appels vers Auth et Orders. |
| `INTERNAL_KEY` | Valeur commune injectée | Authentification interne, au moins 32 caractères. |

Le DNS de Compose trouve le conteneur à partir de son nom ; le registre applicatif conserve le nom logique, les instances et leurs baux. Ce sont deux fonctions complémentaires.

## Vérification

Le test isolé vérifie que Payments annonce le nom DNS configuré. Le test complet se connecte, crée une commande, paie par le Gateway et constate le paiement, l'expédition RabbitMQ et les événements Kafka. Aucun changement de contrat REST n'est nécessaire pour passer du lancement manuel aux conteneurs.

Le registre est en mémoire ; les services se réinscrivent après son redémarrage. La Gateway et le registre sont des instances uniques pour le TP. La présence de SQLite local implique qu'on ne multiplie pas arbitrairement les instances d'écriture Payments : un stockage partagé adapté serait nécessaire avant de distribuer cet état.

Le sujet original LAB5 n'était pas fourni ; cette fiche décrit la contribution Payments présente dans l'archive et son adaptation au LAB6.
