# État des validations

Les fichiers JSON de `evidence/` sont produits par les tests exécutés et datés. Ils ne sont pas recopiés des preuves du groupe.

| Vérification | État |
| --- | --- |
| LAB2 à LAB5 : parcours Payments, protection des accès, idempotence, remboursement | PASS, voir les quatre fichiers `labN-payments-tests.json`. |
| LAB6 : service Node.js isolé, discovery et outbox conservée après redémarrage | PASS, `lab6-payments-tests.json`. |
| Syntaxe de `compose.yaml` | Validée avec `docker compose config --quiet`. |
| Contrat OpenAPI Payments et ses références | PASS, validateur Swagger Parser 12.0.0 ; `openapi-validation.json`. |
| Collection Postman, dont annulation et remboursement | PASS, 8 requêtes et 14 assertions sans échec ; `postman-verification.json`. |
| Construction et test de l'image Payments | PASS, `container-payments-tests.json` : recréation du conteneur, paiement et outbox conservés, CARD/CASH et remboursement. |
| Intégration des vrais services et brokers dans Compose | PASS, les dix contrôles de `lab6-compose-tests.json`, avec gRPC, file RabbitMQ, reprise de Shipping, Kafka et replay Analytics. |
| Publication Docker Hub `rahil0212/msoa-payments:1.0.0` | PASS, push puis pull vérifiés. Digest et caractéristiques dans `docker-image.json`. |
| Images des autres membres disponibles dans leur registre | À fournir par les membres ; les images de référence locales servent aux tests. |
| `docker pull` et déploiement sur la machine d'un autre membre | À réaliser par ce membre ; non observable depuis cette machine. |

## Limites de la preuve

Les tests isolés utilisent des doublures HTTP pour Auth/Orders/Registry et des brokers volontairement arrêtés pour vérifier la persistance de l'outbox. Ils ne prouvent pas à eux seuls un échange RabbitMQ ou Kafka. Le fichier `lab6-compose-tests.json`, lorsqu'il est présent, provient de vrais conteneurs avec les autres services de référence. Les sources de ces interlocuteurs sont attribuées à leurs auteurs dans `integration/README.md`.

Le dépôt contient uniquement de la configuration exemple. `.env`, les clés générées, les sessions et les bases locales sont ignorées et ne doivent pas être poussées. Les identifiants `demo@msoa.shop` / `demo123` et ceux du broker sont les identifiants de démonstration hérités du TP.

L'image publiée est `linux/amd64`, exécutée sous l'utilisateur `node`, avec un port documenté `8085/tcp` et une taille déclarée par Docker de **80 010 261 octets**. Aucun gain par rapport à une VM ou une autre image n'a été mesuré.
