# Vitesse et précision de l'enrichissement (2026-12-04)

Contexte : import de 2 061 objets depuis les notes, enrichis par le worker.
Mesures prises sur le vrai worker (`BackgroundWorkJob`, logs Byparr), pas sur
des estimations.

## Mesures de départ

| Mesure                                   | Valeur                                   |
| ---------------------------------------- | ---------------------------------------- |
| Débit d'enrichissement                   | ~2 objets / min                          |
| Durée d'un job (médiane)                 | 90 s : 98 jobs sur 105 coupés au plafond |
| Requête Byparr (moyenne)                 | 8,5 s, challenge résolu à chaque requête |
| Requêtes Byparr par objet (jeux)         | ~8,5                                     |
| URL Byparr répétées à quelques s d'écart | 13 sur 81 (16 %)                         |
| `/api/shelves?id=` en admin (306 objets) | 12 s, rejoué toutes les 5 s              |

## Fait

- **Byparr en parallèle** (`BYPARR_CONCURRENCY`, défaut 3) : Byparr 3 ouvre
  une page par requête ; 6 requêtes parallèles en 17 s contre ~42 s en série.
  Worker plafonné à 2 × `BYPARR_CONCURRENCY` (6 jobs) au lieu de 3.
- **Cookies d'un site gardés dans le sidecar** (`docker/byparr/endpoints.py`) :
  7,5 s → 3,6 s par page d'un site déjà résolu ; en charge, 74 challenges
  évités pour 6 cookies refusés (résolus comme avant). Latence moyenne
  8,5 s → 5 s.
- **GET Byparr identiques mutualisés** (`flareSolverrRequestGet`) : une
  requête en vol est partagée, une page réussie resservie 10 min (100 pages
  max) ; un échec n'est jamais retenu.
- **Balayage des flags d'enrichissement en une requête** : `/api/shelves` en
  admin 12 s → 0,15 s.
- **Délai souple d'une source compté depuis sa place dans sa file** : un appel
  qui attendait 20 s derrière les autres objets expirait sans être parti
  (RAWG, PriceCharting, Geedie, HDJV dans les logs).
- **Passe scrape informée** : titres et codes-barres des résultats alignés
  entrent dans ses requêtes et son `MatchContext` (saisie « Caleba's » →
  « Cabela's » trouvé par une source API).
- **Résumé par source dans les logs du worker** (`[ProviderStats]`, toutes les
  200 résolutions) : temps cumulé, réussite, timeouts, par type.
- **Journal SQL de Prisma opt-in** en dev (`PRISMA_LOG_QUERIES=1`).

## Pistes restantes (à mesurer avec `[ProviderStats]` avant de trancher)

1. **File à une place par source** (`providerQueueSettings`) : une source qui
   déclare un intervalle (`minRequestIntervalMs`) ou qui scrape est
   sérialisée à l'échelle d'une résolution entière (plusieurs requêtes),
   alors que l'intervalle est une contrainte par requête, déjà appliquée par
   `hostLimiter`. Avec 6 jobs, c'est le plafond de débit des sources scrape
   (MobyGames : recherche + fiche + covers + screenshots ≈ 4 pages). Piste :
   porter l'intervalle déclaré dans le limiteur par hôte et autoriser 2–3
   résolutions concurrentes. Change une règle du contrat → ADR.
2. **Variantes de ponctuation** d'une même requête envoyées chacune au
   navigateur (« Call of Duty: Le Jour… », « Call of Duty : Le Jour… ») :
   4 requêtes sur 81. À dédupliquer par clé de recherche repliée, si les
   sites concernés ignorent la ponctuation (à vérifier).
3. **Poll d'étagère** : tant qu'un objet s'enrichit, l'étagère entière est
   relue toutes les 5 s (417 Ko pour 306 objets, 1,5 Mo pour 1 045). Piste :
   une lecture différentielle (objets modifiés depuis t) fusionnée dans le
   cache, qui garde l'affichage progressif.
4. **Rendu d'une grande étagère** : 957 ms de tâche bloquante pour 1 045
   tuiles (mode dev). `content-visibility` évite la peinture, pas le rendu
   React ni la mesure `layout` de framer-motion. Piste : rendu progressif des
   tuiles hors écran.
