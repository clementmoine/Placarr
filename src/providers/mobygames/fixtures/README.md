# Fixtures MobyGames

Ces fichiers reprennent les échantillons JSON de la documentation officielle de
l'API (`https://www.mobygames.com/info/api/`). La page live est derrière un
challenge Cloudflare : la copie lue est celle de Wayback,
<https://web.archive.org/web/20250101144314/https://www.mobygames.com/info/api/>.

Ce ne sont **pas** des captures live : aucune clé MobyPro n'était disponible le
2026-11-28. Les URL tronquées (`...`) viennent telles quelles de la doc.

| Fichier              | Endpoint documenté                            | Écart avec la doc                                                                                         |
| -------------------- | --------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| `games-normal.json`  | `GET /v1/games?format=normal`                 | Enveloppe `games` dupliquée et mal formée dans la doc, réparée. Deux captures d'écran sur quatre gardées. |
| `platforms.json`     | `GET /v1/platforms`                           | Ajout de `6 PlayStation` et `74 Macintosh`, attestés par l'échantillon `/games`.                          |
| `game-platform.json` | `GET /v1/games/31910/platforms/5`             | Attributs de configuration minimale retirés.                                                              |
| `covers.json`        | `GET /v1/games/15/platforms/5/covers`         | Aucun.                                                                                                    |
| `screenshots.json`   | `GET /v1/games/31910/platforms/5/screenshots` | Aucun.                                                                                                    |
| `error-429.json`     | Réponse 429                                   | Message remis sur une ligne.                                                                              |

Les tests servent ces réponses par chemin d'endpoint, quel que soit l'id
demandé : ils vérifient le mapping, pas la cohérence entre jeux. Dès qu'une clé
existe, remplacer par de vraies captures (une par endpoint) et noter la date.
