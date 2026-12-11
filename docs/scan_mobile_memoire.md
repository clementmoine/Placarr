# Scan sur téléphone : mémoire et plantages iOS

Relevé du 11 décembre 2026, sur iPhone (iOS 18.7, Safari), serveur `pnpm
dev:ssl`. Symptôme : en scannant, Safari affiche « Un problème récurrent est
survenu » et recharge la page. C'est iOS qui tue le processus de la page
quand il dépasse sa mémoire (« jetsam ») ; aucun code ne tourne plus à ce
moment-là.

## Outils de diagnostic

- **Boîte noire** (`lib/client/scan/scanBlackBox.ts`) : chaque étape du
  scan (ouverture, caméra active, code lu, identification, OCR, empreinte,
  index en mémoire, résultat, photo, arrière-plan) est notée dans le
  `localStorage`, 40 étapes au plus. Une session restée ouverte au chargement
  suivant veut dire que la page a été tuée : son journal part à
  `POST /api/scan/crash-report`, rangé dans
  `data/diagnostics/scan-crashes.jsonl` (une ligne JSON par rapport). Le
  bouton de scan (`ScanFAB`) fait l'envoi. Une fermeture normale (écran
  fermé, page quittée) n'envoie rien.
- **Interrupteur `placarr.scan.serverIdentify`** (`serverIdentifyFlag.ts`) :
  `localStorage.setItem("placarr.scan.serverIdentify", "1")` depuis la
  console de l'inspecteur ; le téléphone ne charge plus ni modèles ni index,
  toute l'identification visuelle passe au serveur. Sert à départager
  « reconnaissance sur l'appareil » et « le reste ».
- **Inspecteur web de Safari** (Mac → menu Développement → l'iPhone) :
  onglet Chronologies, cocher **Mémoire** et **Allocations JavaScript**
  (crayon de « Chronologies activées »), enregistrer avant d'ouvrir le scan,
  exporter avant de recharger.

## Ce qui a été mesuré

1. **Index de reconnaissance trop gros chargés sur le téléphone.** Juste
   avant un plantage, l'iPhone téléchargeait l'index de Magic (129 Mo en
   f16, plus 21 Mo de description) alors que son budget résident est de
   80 Mo : la taille n'était regardée qu'après le chargement complet.
2. **Avec l'interrupteur serveur, la page mourait quand même** (~30 s) :
   l'identification sur l'appareil n'était pas la seule cause.
3. **Chronologie mémoire** : 700 à 1 000 Mo au total.
   - « page » (vidéo, canvas, images décodées) : 500–700 Mo dès la caméra ;
   - JavaScript : +45 Mo/s pendant ~10 s (114 → 574 Mo) puis chute au
     ramasse-miettes, alors que les instantanés du tas ne montrent que
     70–89 Mo d'objets vivants. Ce sont des déchets : des copies d'images
     caméra pleine taille, plusieurs fois par seconde.

## Corrections

- **Index** : `shardFitsDevice` — sur un appareil à mémoire limitée (Safari
  ne donne pas `navigator.deviceMemory`, il l'est toujours), un index plus
  gros que la moitié du budget résident (40 Mo) n'entre pas dans le
  périmètre du téléphone ; le serveur reconnaît ces cartes. Écartés
  aujourd'hui : Magic (129 Mo), Yu-Gi-Oh (45 Mo). Le filtre est appliqué au
  manifeste (`/api/identify/packs`), avant tout téléchargement.
- **Code-barres sur iPhone** : Safari n'a pas de `BarcodeDetector`, le
  ponyfill ZXing recopiait l'image 1080 × 1920 (8 Mo) huit fois par seconde.
  Il lit maintenant une image réduite à 960 px (`zxingFrameSize`, ~2 Mo),
  cinq fois par seconde (`barcodeTickMs`) ; le détecteur natif garde la
  vidéo telle quelle, huit fois par seconde.
- **Canvas** : Safari iOS plafonne la mémoire de tous les canvas réunis et
  ne rend la leur qu'au ramasse-miettes.
  - les boucles par image (contours, coins, netteté, code-barres) gardent
    un seul canvas chacune (`frameCanvas`) ;
  - les canvas jetables d'une identification sont vidés dès qu'on en a
    tiré l'image (`releaseCanvas`, remise à 0 × 0).
- **Boucle de vision** : les contours de la carte sont cherchés ~15 fois par
  seconde (`minIntervalMs` de `startVideoFrameLoop`) au lieu de chaque image
  présentée ; le cadre dessiné a son propre amorti.
- **Arrière-plan** : la caméra est rendue quand la page est masquée (autre
  app, écran verrouillé) et relancée au retour (`usePageVisible` dans
  `useScannerCamera`).

## À mesurer, puis leviers suivants

- Refaire une chronologie mémoire sur iPhone : la courbe JavaScript doit
  rester plate, le total nettement sous 700 Mo.
- Si la catégorie « page » reste haute : demander la caméra en 1280 × 720
  sur un appareil à mémoire limitée (aujourd'hui 1920 × 1080, pour lire la
  ligne de collection en pleine résolution ; à vérifier sur la lecture du
  numéro de carte).
- ~~Tableaux de gris de la détection de contours alloués à chaque passage~~ :
  réutilisés depuis le 11 décembre (`rgbaToGray(…, into)`, `readDetectGray`).
  Reste l'image des pixels (`getImageData`), qu'on ne peut pas réutiliser.

## Sources

- [Safari Developer – Timelines (Apple)](https://support.apple.com/en-ie/guide/safari-developer/dev935efea11/mac)
- [WebKit Bug 256703 – appli Wasm tuée sur iOS](https://bugs.webkit.org/show_bug.cgi?id=256703)
- [Total Canvas Memory Use Exceeds The Maximum Limit (pqina)](https://www.pqina.nl/blog/total-canvas-memory-use-exceeds-the-maximum-limit/)
- [WebKit Bug 195325 – mémoire des canvas, contournement 0 × 0](https://bugs.webkit.org/show_bug.cgi?id=195325)
- [WebKit Bug 222898 – fuite getUserMedia en changeant de caméra](https://bugs.webkit.org/show_bug.cgi?id=222898)
