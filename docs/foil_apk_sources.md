# Foil data — network vs APK (analyse ouverte)

Objectif : sync auto **sans téléphone**. Frida = QA seulement, jamais une source de dump produit.

**Règle :** toute dépendance APK restante doit rester **visible** (cette doc + gaps admin `apk-gated`), pas une dette silencieuse. OK de garder l’APK tant que c’est noté et qu’on pousse l’analyse.

## Pokémon (TCG Live)

| Artifact                                                | Source actuelle      | Sans APK ?      | Analyse                                                                                |
| ------------------------------------------------------- | -------------------- | --------------- | -------------------------------------------------------------------------------------- |
| `foil/shaders/*.frag`, shared textures, material sheets | CDN `shadersbundle`  | **Oui**         | —                                                                                      |
| `cards/{lang}/{set}/{card}/`                            | CDN card UnityFS     | **Oui**         | Stem list = Malie ou `--from-manifest`                                                 |
| `catalog.sqlite`                                        | Malie ∪ config-cache | **Oui** (Malie) | config-cache = `data/pokemon/staging/config-cache` only (pas de fallback hors staging) |
| `foil/card-uv-rect.json`                                | APK Card mesh        | **Non**         | Pin rect connu ou hunt mesh CDN — **analyse ouverte**                                  |
| `cards/back.webp`                                       | APK `cardBack`       | **Non**         | Hunt CDN / pin one-shot — **analyse ouverte**                                          |
| Frida / Card-Dex                                        | Device UI            | N/A             | Verify only                                                                            |

## Lorcana

| Artifact                                         | Source actuelle              | Sans APK ? | Analyse                                                                                            |
| ------------------------------------------------ | ---------------------------- | ---------- | -------------------------------------------------------------------------------------------------- |
| `foil/web/*`                                     | cards.disneylorcana.com      | **Oui**    | —                                                                                                  |
| `cards/` + `catalog.sqlite` + `cards-index.json` | LorcanaJSON                  | **Oui**    | —                                                                                                  |
| `foil/shaders/*`, textures, `foil/manifest.json` | Unity APK                    | **Non**    | Pas de CDN Unity public connu — **analyse ouverte** ; auto = web+cards ; WebGL = one-shot APK rare |
| `cards/back.webp`                                | Unity dump                   | **Non**    | Pin / site — **analyse ouverte**                                                                   |
| CSS finish/varnish coverage                      | Site + catalogue `foilTypes` | **Oui**    | Gaps `lorcana-css-*-fallback` si nouveau type → silver/hotFoil only                                |

## Sync auto

- **Store fetch sans téléphone** : étape commune « client du jeu » (`ensurePackClient`, ADR-026) avant chaque Sync catalogue et chaque Extract (bouton Sync + auto-sync worker) ; le pack la déclare par `catalog.ensureClient = apkStoreClient(packId)`. Probe `versionCode`, télécharge le XAPK seulement s’il est plus récent que `apk-store-meta.json`, dépose base + splits (noms normalisés `base.apk` / `split_*.apk`) dans `data/<pack>/staging/apks/`, puis enchaîne l’extract. Auto-sync 1×/jour (`PLACARR_APK_STORE_CHECK_MS`, off via `PLACARR_APK_STORE_AUTO=0`) : nouvel APK → extract complet ; sinon → catalogue réseau (Malie / CDN / LorcanaJSON / web) **sans** Unity, graphe produits, faces papier ni audits. Un Sync manuel reste complet. Source de vérité package : `androidPackageId` (`cataloguePacks`). Pas d’ADB, pas d’upload manuel.
- **Dumps Unity sautés** quand les artifacts disque (UV + dos Pokémon ; shaders / textures / manifest / dos Lorcana) sont déjà plus récents que les APKs — un re-run ne rescane pas l’APK pour rien.
- **Pokémon CDN** : AssetManifests re-téléchargés seulement si `version` / `content_dir` / `content_base` / langs ont bougé (meta `.cdn-target.json`). Dump interrompu → reprise `skipExisting` des `manifest_*.json` déjà là. JSON compact + yield entre manifests (heartbeat). `shadersbundle` → frags / textures / material sheets skippés si déjà plus récents que le bundle.
- **Malie** : cache `malie-identities.json.gz` + fingerprint des revisions — si rien n’a bougé, pas de reparse des ~1.4k DB. Progress via `console.log` (tee admin + heartbeat). Yield pendant un reparse forcé.
- **Adresse stable** (27 décembre 2026) : `https://d.cdnpure.com/b/XAPK/<paquet>?version=latest`
  répond par une redirection, sans challenge. Le dernier segment de l'adresse rendue est
  `<paquet>_<versionCode>_<empreinte>` en base64 : la sonde lit donc le numéro de version sans
  rien télécharger. Elle passe avant les pages ci-dessous, gardées en secours. Vérifié sur neuf
  paquets.
- **Applications d'images** : `onepiece` (ONE PIECE Teaching, 116 Mo) et `dragonball/cg` (Masters
  Tutorial, 101 Mo) déclarent aussi `androidPackageId`, sans `hasFoilMeta`. Leur application ne
  donne que des faces (`shared/unityApp/cardFaces.ts`). Accord du propriétaire le 27 décembre 2026.
- Miroirs (couverture vérifiée) : **APKPure** (Lorcana ; probe via FlareSolverr, binaire via `d.cdnpure.com` — `d.apkpure.com` 403 le TLS Node même avec cookies Flare) puis **APKCombo** (mort depuis, voir le statut plus bas). Uptodown : download derrière Cloudflare Turnstile, **à rechecker via Byparr** ; challenge seul ne vaut pas exclusion.
- Garde-fous : versionCode introuvable = `unavailable` (jamais de download deviné) ; le `manifest.json` du XAPK doit nommer le bon package ; réponse non-ZIP (challenge Cloudflare) rejetée. la signature de l'éditeur est comparée à `androidSignerSha256` avant la pose. Sans `apksigner` sur la machine, ce contrôle-là est sauté ; les applications d'images le refont avant de lire et **refusent** alors l'APK. L'image Docker (Alpine) n'a pas `apksigner` : à y ajouter avant de compter sur ces faces dans le conteneur.
- Un client indisponible n'arrête pas la Sync : la panne paraît dans son relevé des sources (« client du jeu »).
- Provenance inconnue (pas de `versionCode` dans le meta) → le prochain passage store établit la baseline.
- Lorcana sans APK : phases web + cards + products (CLI skip Unity déjà).
- Gaps admin taguent `apk-gated` quand WebGL / back / UV manquent faute d’APK.

## Statut mirrors (validé 2026-10-29 via Byparr + code réel)

> **Mis à jour le 2026-12-27** : le CDN d'APKPure (`d.cdnpure.com/b/XAPK/<paquet>?version=latest`)
> sert bien Pokémon TCG Live, version 1.45.1, 137 Mo, déposée le 2026-12-15. Seule sa page web
> manque. Vu par lecture des en-têtes, sans télécharger ; relevé complet dans
> [la note Yu-Gi-Oh!](backlog/2026-12-27-app-yugioh.md). Les lignes « non hébergé » et « plus
> aucune source store » ci-dessous datent d'octobre.

- **APKPure** : Lorcana `vc=14571530` = notre meta — sain. Pokémon TCG Live (`com.pokemon.pokemontcgl`) **non hébergé** (page Error).
- **APKCombo** : **NXDOMAIN** (domaine mort, confirmé depuis la machine et depuis le conteneur Byparr). Plus aucune source store pour Pokémon.
- **Conséquence** : `probeStoreLatest` renvoie `null` pour Pokémon → `unavailable` → APK jamais re-téléchargé (et `shouldDownloadStoreApk` ignore `hasApks` par contrat). Récupération ADB one-shot : `tsx scripts/pullApkFromDevice.ts` (pas d'alias npm) — voir ce script.
- **Lorcana** : l’APKPure XAPK ne contient que `base.apk` (6 fichiers `assets/bin/Data/`) ; le contenu Unity (62 frags, textures, dos) est dans `split_UnityDataAssetPack.apk`, disponible uniquement sur l’appareil installé. À tirer avec `tsx scripts/pullApkFromDevice.ts -- --pack lorcana`. Sans ce split, un re-merge throw (`LORCANA_SHADER_FRAG_COUNT`).

Voir aussi : [foil_effects.md](foil_effects.md), [backlog.md](backlog.md) §Foil, `src/providers/pokemon/live/cdn/sources.ts`.

**One Piece** : pas de client / APK foil connu — voir [one_piece_tcg.md](one_piece_tcg.md).

**Naruto** (pack ombrelle, CACG FR d’abord) : idem (pas de client foil) — voir [naruto_carddass_tcg.md](naruto_carddass_tcg.md).
