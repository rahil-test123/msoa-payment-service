# LAB7 • Orchestration de Payments

Rahil Msouhli · Master Big Data & Data Science

**Tests du 16 décembre 2026.** Le [test individuel](evidence/individual.json) vérifie les deux manifests NGINX avec trois répliques de Payments, une capture répétée, un remboursement et le remplacement d’un pod. Le [test intégré](evidence/integration.json) suit le paiement via la Gateway de la plateforme de groupe.

Ce dossier déploie uniquement Payments et son proxy NGINX. Il réutilise l’image Docker Hub `rahil0212/msoa-payments:1.0.0` du LAB6. Les tests ciblent le contexte `docker-desktop` et le namespace dédié `lab7-payments-solo`.

## Démonstration locale

Depuis la racine du dépôt, avec Python 3.10+, kubectl et Kubernetes activé dans Docker Desktop sur un nœud avec provisionnement de volumes.

```powershell
Set-Location labs/lab7
python lab7.py deploy
kubectl --context docker-desktop -n lab7-payments-solo get deployments,pods,services -o wide
python verify.py
python verify.py --failure
```

Le déploiement crée le namespace et génère une clé interne aléatoire dans le Secret `payments-lab7` à la première exécution. Les tests ouvrent temporairement les ports locaux 28085 et 18085. Éviter les appels concurrents pendant les mesures. Les résultats locaux sont écrits dans `results/` après validation.

Pour montrer l’API, lancer ce transfert puis ouvrir [la sonde de santé](http://127.0.0.1:28085/health) dans un navigateur. Arrêter le transfert avec Ctrl+C avant les tests.

```powershell
kubectl --context docker-desktop -n lab7-payments-solo port-forward svc/payments 28085:8085
```

## I et II • Disponibilité et déploiement

Sur une machine unique, une saturation CPU, mémoire ou disque peut rendre la plateforme entière indisponible. La réplication couvre la perte d’un processus ou d’un pod. Pour couvrir la perte d’un hôte, il faut répartir les instances et rendre le stockage disponible sur plusieurs machines.

- [deployment.yaml](deployment.yaml) définit un Deployment apps/v1 de trois répliques, le sélecteur `app=payments`, les sondes HTTP et un volume de 256 Mi. Les trois processus partagent le fichier SQLite sur le même nœud. En production multinœud, il faudrait une base transactionnelle adaptée à la concurrence et un mécanisme de déduplication.
- Les demandes initiales de 100 mCPU et 128 Mi par pod réservent au total 300 mCPU et 384 Mi. Les limites de 500 mCPU et 256 Mi par pod laissent de la marge pour les pointes et doivent être ajustées après mesure.
- [service.yaml](service.yaml) crée un Service v1 ClusterIP sur le port 8085, avec le même port cible et le même sélecteur. Son nom DNS reste stable pendant les remplacements.

Le test individuel désactive les brokers avec `LAB4=0` et exerce les routes internes de capture et de remboursement avec une commande simulée. Les routes publiques d’achat nécessitent Auth et Orders. Pour l’intégration, le Secret peut fournir la clé interne commune et les variables `REGISTRY_URL`, `GATEWAY_INTERNAL_URL`, `LAB4=1`, `RABBITMQ_URL` et `KAFKA_BROKERS`. Le nom annoncé `payments-nginx` doit être résolu depuis la Gateway. Le code métier et les contrats restent ceux du LAB6.

## III • Équilibrage et reprise

Après le déploiement de Payments, [lab7.py](lab7.py) configure NGINX en trois étapes.

1. Le script relève les IP des trois pods prêts par ordre de nom, remplit le modèle [nginx.conf](nginx.conf) et crée le ConfigMap `payments-nginx`.
2. [nginx-deployment.yaml](nginx-deployment.yaml) lance le proxy et monte la configuration. Une annotation contient son empreinte SHA-256 pour renouveler le pod NGINX quand les IP changent.
3. [nginx-service.yaml](nginx-service.yaml) expose le proxy dans le cluster à l’adresse `payments-nginx:8085`. Le sélecteur `app=payments-nginx` dirige les requêtes vers le proxy.

Exécuter `python lab7.py sync` après un remplacement manuel ou un redémarrage du cluster. Cette commande actualise le ConfigMap, applique les deux manifests NGINX et valide la configuration avec `nginx -t`.

Pour contrôler le routage depuis le cluster, exécuter cette commande dans PowerShell. Le Service NGINX doit répondre avec le statut HTTP 200, le nom `payments`, l’état `UP` et l’adresse de la réplique dans `X-Upstream`.

```powershell
kubectl --context docker-desktop -n lab7-payments-solo exec deployment/payments -- node -e "fetch('http://payments-nginx:8085/health').then(async r => console.log(r.status, await r.json(), r.headers.get('X-Upstream')))"
```

Les poids 1, 2 et 3 simulent le rapport des capacités CPU de B, D et E (8, 16 et 24 cœurs). [verify.py](verify.py) compte les réponses par adresse grâce à l’en-tête `X-Upstream`. L’option `--failure` supprime un seul pod Payments du namespace de test. Le ReplicaSet le remplace. Une série intermédiaire mesure le trafic avec les anciennes IP, puis le script resynchronise le proxy et vérifie les trois destinations.

| Preuve | Contrôles |
| --- | --- |
| [Essai individuel](evidence/individual.json) | Santé, accès 401 et 403, capture répétée, remboursement, refus de recapture, répartition et remplacement du pod. |
| [Extrait Payments de l’essai intégré](evidence/integration.json) | Appels via la Gateway et le Service, événement payment.captured, remboursement et trois séries de 60 requêtes. |

Dans les fichiers de preuve, `podsBefore` et `podsAfter` identifient le pod remplacé et sa nouvelle IP. Les séries `before`, `stale` et `after` comptent chacune 60 requêtes. Après synchronisation de NGINX, les trois pods reçoivent respectivement 10, 20 et 30 requêtes.

## IV • Proposition pour la version 2.0

| Stratégie | Capacité et trafic | Si la v2 est défectueuse |
| --- | --- | --- |
| Rolling | Trois pods, un de plus pendant la relève. Les versions coexistent. | L’exposition croît par étapes. Revenir à la révision précédente avec rollout undo. |
| Blue/Green | Deux groupes complets de trois pods. Bascule après validation. | Tous les nouveaux appels sont exposés après bascule. Revenir au groupe bleu encore disponible. |
| Canary | Trois pods v1 et un premier pod v2. Augmenter progressivement la part de trafic de la v2. | Retirer le trafic du canari pour limiter l’impact aux utilisateurs déjà exposés. |

Je retiens RollingUpdate avec `maxSurge: 1` et `maxUnavailable: 0` afin de limiter la capacité supplémentaire. La transition v2 ci-dessous est une proposition. L’essai utilise la v1.0.0. Pendant un déploiement réel, le proxy doit suivre les EndpointSlices, y compris lorsque quatre pods coexistent. Le script local synchronise les trois adresses après stabilisation. Les deux versions doivent partager des contrats et un schéma de données compatibles.

```mermaid
flowchart LR
    G[API Gateway] --> N[NGINX]
    N --> P[Pods Payments prêts]
    P --> A[3 v1]
    A --> B[3 v1 et 1 v2]
    B --> C[2 v1 et 1 v2]
    C --> D[1 v1 et 2 v2]
    D --> E[3 v2]
```

Chaque relève ajoute un pod v2, vérifie sa disponibilité puis retire un pod v1. Le schéma condense les deux dernières relèves.
