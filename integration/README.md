# Sources de référence pour les tests d'équipe

`team/` contient les **autres services du groupe**, l'infrastructure et les utilitaires partagés copiés de l'archive LAB5. Ils permettent de tester Payments avec de vrais interlocuteurs. Leur présence n'attribue pas ces implémentations à Rahil.

| Responsable d'origine | Service |
| --- | --- |
| Hamza Elhaddaji | Auth |
| Israa Sekkat | Catalog |
| Mouhcine Ayar | Inventory |
| Ossama Ashad | Orders |
| Mohamed Amine Karany | Shipping |
| Équipe / LAB5 | Analytics, Gateway, Registry et bibliothèques communes |
| **Rahil Msouhli** | **Payments, à la racine du dépôt** |

Le Dockerfile de référence a une cible par composant. Chaque image lance un seul composant, avec son propre état et ses dépendances. Payments est construit séparément avec le Dockerfile à la racine ; son image n'inclut aucun autre service.

Ces sources sont un outil de validation locale. Le déploiement demandé dans la partie III du LAB6 utilise `compose.yaml`, des références d'images publiées et aucun contexte de compilation. Les coéquipiers doivent fournir leurs véritables tags de registre avant ce déploiement sans sources. Voir `PROVENANCE.json` pour l'origine des fichiers.
