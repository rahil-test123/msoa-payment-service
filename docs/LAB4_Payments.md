# LAB4 - Payments / Rahil Msouhli

## Partie attribuée

Rahil présente **Payments comme publisher RabbitMQ** ; Mohamed Amine Karany présente Shipping comme consumer. L'ajout Kafka permet aussi de rendre le paiement visible dans Analytics. Le contrat REST du LAB3 reste inchangé.

## Décision et fonctionnement

Un appel REST synchrone Payments → Shipping couplerait le succès du paiement à la disponibilité de Shipping. La file de travail permet de répondre dès que le paiement et son travail sortant sont sauvegardés.

Dans `backend/services/payments/index.mjs`, la capture écrit dans **une même transaction SQLite** le paiement, une commande `shipment.prepare` dans l'outbox RabbitMQ et un événement `payment.captured` dans l'outbox Kafka. La transaction est atomique dans la base Payments ; elle ne constitue pas une transaction distribuée entre services.

`backend/communication/outbox.mjs` réessaie toutes les 500 ms. La ligne n'est supprimée qu'après confirmation du transport. `rabbitmq.mjs` utilise une file durable, un message persistant et un canal de confirmation. Si le processus s'arrête après publication mais avant suppression, une livraison en double est possible : Shipping déduplique par commande avant l'acquittement. La garantie attendue est **au moins une fois**, avec traitement idempotent.

Commande RabbitMQ :

```json
{
  "type": "shipment.prepare",
  "version": 1,
  "messageId": "payment-uuid",
  "order": {
    "id": "order-uuid",
    "userId": "customer-id",
    "status": "PAID",
    "customer": {"name": "Client", "address": "12 Rue Exemple", "city": "Casablanca"}
  }
}
```

File : `msoa.shipping.prepare.v1`. File de rejet : `msoa.shipping.prepare.v1.dead`. Kafka reçoit un événement versionné avec `eventId`, `type`, `source`, `orderId`, `occurredAt` et `data.amount`, sans adresse du client. Les remboursements produisent `payment.refunded`.

## Démonstration

1. Démarrer l'architecture Compose du README, se connecter et créer une commande.
2. Exécuter `docker compose stop shipping`.
3. Payer par `POST /api/payments` : statut `SUCCESS` malgré l'arrêt de Shipping.
4. Contrôler la file : `docker compose exec rabbitmq rabbitmqctl list_queues name messages_ready`.
5. Exécuter `docker compose start shipping` et consulter `GET /api/shipments/order/{orderId}` par le Gateway.
6. Répéter le paiement : le même identifiant est retourné, aucun nouveau paiement n'est créé.

`npm run test:compose` automatise ce scénario dans un projet de test distinct. Le service isolé d'origine est conservé sous `labs/lab4/`. Les questions originales du LAB4 n'étant pas jointes, cette fiche décrit les décisions visibles dans le dépôt de référence.
