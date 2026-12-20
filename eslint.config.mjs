import "./eslint-ts6-alias.cjs";
import pluginQuery from "@tanstack/eslint-plugin-query";
import nextCoreWebVitals from "eslint-config-next/core-web-vitals";
import nextTypescript from "eslint-config-next/typescript";
import prettierRecommended from "eslint-plugin-prettier/recommended";

// Next 16 : `next lint` n'existe plus et eslint-config-next est nativement en
// flat config — plus de FlatCompat. `pnpm lint` = `eslint .`.
//
// « Un seul chemin » (CLAUDE.md) : ces bibliothèques ne s'importent que dans
// leur module commun, qui en fixe l'usage pour toute l'app. Chaque entrée
// nomme ce module ; son fichier propriétaire est exempté plus bas.
const SHARED_CHANNEL_IMPORTS = [
  {
    name: "html-entities",
    message:
      "Décodage des entités HTML : passe par @/lib/text/html (decodeHtmlEntities, decodeHtmlLine, htmlToLine…).",
  },
  {
    name: "fast-levenshtein",
    message:
      "Distance d'édition : passe par @/lib/text/editDistance ; pour comparer des titres, par core/enrich/titles/titleSimilarity.",
  },
  {
    name: "p-queue",
    message:
      "Files en mémoire : passe par @/lib/async (adaptateur commun, priorité interactive, contexte du job).",
  },
];

const SHARED_CHANNEL_OWNERS = [
  "src/lib/text/html.ts",
  "src/lib/text/editDistance.ts",
  "src/lib/async.ts",
];

// Moteur de présentation (ADR-048) : les rendus des supports ne s'importent
// que dans le moteur ; tout écran passe par `<PhysicalObject>` avec la
// description de l'objet, sans choisir lui-même un support.
const SUPPORT_RENDERS = [
  "Book3D",
  "CaseBox3D",
  "Cartridge3D",
  "CartridgeFace",
  "Console3D",
  "Disc3D",
  "DiscFaceArt",
  "DiscOpticalBack",
  "FaceFinishLayer",
];
const SUPPORT_RENDER_IMPORTS = [
  {
    group: SUPPORT_RENDERS.flatMap((name) => [
      `@/components/${name}`,
      `**/${name}`,
    ]),
    message:
      "Rendu de support réservé au moteur de présentation — passe par <PhysicalObject> (src/components/PhysicalObject.tsx) avec describeObject (ADR-048).",
  },
];
const SUPPORT_RENDER_ENGINE = [
  "src/components/PhysicalObject.tsx",
  "src/components/PhysicalObjectStage.tsx",
  ...SUPPORT_RENDERS.flatMap((name) => [
    `src/components/${name}.tsx`,
    `src/components/${name}.test.{ts,tsx}`,
  ]),
];

// `eslint-ts6-alias.cjs` doit rester le premier import : typescript-eslint 8
// n'a pas d'API TS 7. `tsc` / `next build` restent sur typescript@7.
// Attente recopiée (`new Promise((r) => setTimeout(r, ms))`) : passer par
// `sleep(ms, signal?)` de `@/lib/async`, annulable. Une course de délai
// (`setTimeout(() => reject(…))`) reste permise.
const LOCAL_SLEEP_MESSAGE =
  "Attente recopiée interdite — utilise sleep(ms, signal?) de @/lib/async.";
const LOCAL_SLEEP_SELECTORS = [
  {
    selector:
      'NewExpression[callee.name="Promise"] > ArrowFunctionExpression > CallExpression.body[callee.name="setTimeout"][arguments.0.type="Identifier"]',
    message: LOCAL_SLEEP_MESSAGE,
  },
  {
    selector:
      'NewExpression[callee.name="Promise"] > ArrowFunctionExpression > BlockStatement > ExpressionStatement > CallExpression[callee.name="setTimeout"][arguments.0.type="Identifier"]',
    message: LOCAL_SLEEP_MESSAGE,
  },
];

// Entités HTML décodées à la main (`.replace(/&amp;/g, "&")`…) : un seul
// décodeur pour l'app, `decodeHtmlEntities` / `decodeHtmlLine` /
// `htmlToLine` de `@/lib/text/html` (toutes les entités, sans double
// décodage). Audit global, lot D.4.
const HTML_ENTITY_SELECTORS = [
  {
    selector:
      "CallExpression[callee.property.name=/^replace(All)?$/][arguments.0.regex.pattern=/&(amp|quot|apos|lt|gt|nbsp|[a-z]+(acute|grave|circ|uml|cedil|quo|lig);|#)/i]",
    message:
      "Entités HTML décodées à la main — passe par decodeHtmlEntities / decodeHtmlLine / htmlToLine de @/lib/text/html.",
  },
];

// Rôle d'image monté à la main dans une source (`back-${region}`,
// `${region}-support`, role: "back") : passe par imageRole(face, région) de
// @/core/enrich/media/imageRoles, la seule grammaire relue par le cœur.
const IMAGE_FACE_PREFIX =
  "back|spine|disc|label|cart|cart-end|support|manual|page|poster";
// Accents : un seul pliage, `@/lib/text/fold` (foldDiacritics, foldMarks,
// foldCompatMarks, textMatchKey). Onze copies de `normalize("NFKD")` puis
// retrait des marques avaient poussé à côté (audit du 11 décembre 2026).
const TEXT_FOLD_SELECTORS = [
  {
    selector:
      "CallExpression[callee.property.name='normalize'][arguments.0.value=/^NFK?D$/]",
    message:
      "Accents retirés à la main — passe par foldDiacritics / foldMarks / foldCompatMarks / textMatchKey de @/lib/text/fold.",
  },
];
const IMAGE_ROLE_SELECTORS = [
  {
    selector: `TemplateLiteral[quasis.0.value.raw=/^(${IMAGE_FACE_PREFIX})-$/]`,
    message:
      "Rôle d'image écrit à la main — passe par imageRole(face, région) de @/core/enrich/media/imageRoles.",
  },
  {
    selector:
      'TemplateLiteral[quasis.length=2][quasis.0.value.raw=""][quasis.1.value.raw="-support"]',
    message:
      "Rôle d'image écrit à la main — passe par imageRole(face, région) de @/core/enrich/media/imageRoles.",
  },
  {
    selector: `ObjectExpression:has(> Property[key.name=/^(url|type)$/]) > Property[key.name="role"] > Literal[value=/^((${IMAGE_FACE_PREFIX})(-[a-z]+)?|[a-z]+-support)$/]`,
    message:
      "Rôle d'image écrit à la main — passe par imageRole(face, région) de @/core/enrich/media/imageRoles.",
  },
];

const eslintConfig = [
  {
    // `next lint` gérait ces exclusions ; avec `eslint .` elles doivent être
    // explicites. tests/fixtures = fichiers générés (record réseau),
    // scratch/ = scripts de debug gitignorés (Prettier les saute déjà).
    ignores: [
      ".next/",
      // Build du serveur de dev sur base de test (`pnpm dev:testdb`).
      ".next-testdb/",
      "node_modules/",
      "public/",
      "coverage/",
      "tests/fixtures/",
      // Captures de sites (HTML, bundles JS minifiés) à côté des tests.
      "**/fixtures/",
      "scratch/",
      // Worktrees des sessions Claude : d'autres branches, lintées chez elles.
      ".claude/worktrees/",
      // Runtime local d'un outil d'agent tiers (auto-gitignoré) — pas du source.
      ".github/modernize/",
      // Dumps / audit locaux (gitignorés) — pas du source produit.
      "data/",
      ".tmp-foil-audit/",
      ".tmp-rebase-aside/",
      "**/unity/.venv/",
      "scripts/**/.venv/",
      // Client Prisma généré (prisma generate) — jamais édité à la main.
      "src/generated/",
      "next-env.d.ts",
      "eslint-ts6-alias.cjs",
    ],
  },
  ...nextCoreWebVitals,
  ...nextTypescript,
  ...pluginQuery.configs["flat/recommended"],
  prettierRecommended, // Ensures Prettier rules are applied
  {
    files: ["**/*.{ts,tsx}"],
    rules: {
      // Sweep 2026-07-02 : les ~130 `any` hérités sont typés — la règle est
      // remontée en erreur pour empêcher toute réintroduction.
      "@typescript-eslint/no-explicit-any": "error",
      // Sweep 2026-07-02 : imports/variables morts purgés — en erreur, avec
      // les conventions habituelles (`_` = volontairement inutilisé,
      // rest-siblings = destructuration d'omission).
      "@typescript-eslint/no-unused-vars": [
        "error",
        {
          args: "after-used",
          argsIgnorePattern: "^_",
          varsIgnorePattern: "^_",
          caughtErrorsIgnorePattern: "^_",
          ignoreRestSiblings: true,
        },
      ],
    },
  },
  {
    files: ["src/**/*.{ts,tsx}", "scripts/**/*.{ts,mjs}", "tests/**/*.ts"],
    rules: {
      "no-restricted-imports": [
        "error",
        { paths: SHARED_CHANNEL_IMPORTS, patterns: SUPPORT_RENDER_IMPORTS },
      ],
    },
  },
  {
    // Le moteur lui-même : ses rendus s'importent entre eux. Une règle
    // redéfinie remplace celle du bloc général : on reprend les canaux.
    files: SUPPORT_RENDER_ENGINE,
    rules: {
      "no-restricted-imports": ["error", { paths: SHARED_CHANNEL_IMPORTS }],
    },
  },
  {
    // Journal : `@/lib/log` (niveau LOG_LEVEL, contexte `[Scope]`). Il écrit
    // par console, donc le journal des Extract dans l'admin reçoit toujours
    // les lignes. Tout src/ ; scripts/ garde console.
    files: ["src/**/*.{ts,tsx}"],
    ignores: [
      "src/**/*.test.{ts,tsx}",
      "src/lib/log.ts",
      // Le tee des Extract remplace console.* lui-même.
      "src/lib/admin/catalogueExtractRunner.ts",
    ],
    rules: {
      "no-console": "error",
    },
  },
  {
    // Variables d'environnement : une seule porte, `@/lib/env` (lecture
    // paresseuse, alias, interrupteurs et nombres). Les noms y passent en
    // littéral pour que `lib/guards/envExampleGuard.test.ts` les retrouve.
    // Les tests posent leurs variables (vi.stubEnv) ; scripts/ et prisma/
    // gardent process.env. `src/instrumentation.ts` lit NEXT_RUNTIME en
    // clair : Next ne remplace que ce littéral à la compilation.
    files: ["src/**/*.{ts,tsx}"],
    ignores: [
      "src/lib/env.ts",
      "src/instrumentation.ts",
      "src/**/*.test.{ts,tsx}",
    ],
    rules: {
      "no-restricted-properties": [
        "error",
        {
          object: "process",
          property: "env",
          message:
            "Lis les variables d'environnement par @/lib/env (readEnv, readEnvFlag, readEnvNumber, hasEnv) et documente-les dans .env.example.",
        },
      ],
    },
  },
  {
    files: ["src/**/*.{ts,tsx}", "scripts/**/*.{ts,mjs}"],
    ignores: ["src/lib/async.ts", "src/lib/text/fold.ts", "**/*.test.{ts,tsx}"],
    rules: {
      "no-restricted-syntax": [
        "error",
        ...LOCAL_SLEEP_SELECTORS,
        ...HTML_ENTITY_SELECTORS,
        ...TEXT_FOLD_SELECTORS,
      ],
    },
  },
  {
    files: SHARED_CHANNEL_OWNERS,
    rules: { "no-restricted-imports": "off" },
  },
  {
    // Images : `next/image` passe par `RemoteImage` (vignettes distantes).
    // Ailleurs dans les composants, `<img>` est voulu : textures et faces 3D,
    // assets de pack servis par l'app, data URI, canvas. L'exception tient ici
    // plutôt qu'en 60 commentaires (audit du 11 décembre 2026, lot 6).
    files: [
      "src/components/**/*.tsx",
      "src/app/shelves/[[]shelfId]/checklist/**/*.tsx",
    ],
    rules: { "@next/next/no-img-element": "off" },
  },
  {
    // Scripts CommonJS : require() est l'idiome attendu.
    files: ["**/*.cjs"],
    rules: {
      "@typescript-eslint/no-require-imports": "off",
    },
  },
  {
    // Convention HTTP sortant : tout appel réseau d'un provider passe par la
    // couche partagée `@/lib/http` (httpGet/httpPost/httpHead,
    // fetchTextWithFlareFallback) — timeout, abort du job ambiant, dédup et
    // soft-ban y sont centralisés. Ni `fetch()` nu ni import direct d'axios.
    files: ["src/providers/**/*.{ts,tsx}"],
    rules: {
      "no-restricted-syntax": [
        "error",
        // Redéfinie ici, la règle remplace celle du bloc général : on la reprend.
        ...LOCAL_SLEEP_SELECTORS,
        ...HTML_ENTITY_SELECTORS,
        ...TEXT_FOLD_SELECTORS,
        ...IMAGE_ROLE_SELECTORS,
        {
          selector: 'CallExpression[callee.name="fetch"]',
          message:
            "fetch() nu interdit dans un provider — passe par @/lib/http (httpGet/httpPost/httpHead ou fetchTextWithFlareFallback).",
        },
      ],
      "no-restricted-imports": [
        "error",
        {
          paths: [
            {
              name: "axios",
              message:
                "Import direct d'axios interdit dans un provider — passe par @/lib/http (httpGet/httpPost/httpHead ; isAxiosError y est ré-exporté).",
            },
            // Une règle redéfinie remplace celle du bloc général : on la
            // reprend pour que les providers restent verrouillés.
            ...SHARED_CHANNEL_IMPORTS,
          ],
        },
      ],
    },
  },
  {
    // Exemption assumée : scrape CDN UnityFS séquentiel maison (canary,
    // soft-ban CloudFront dédié) — ne pas migrer vers @/lib/http.
    files: ["src/providers/pokemon/live/cdn/index.ts"],
    rules: {
      "no-restricted-syntax": "off",
      "no-restricted-imports": "off",
    },
  },
  {
    // Tests : ils mockent la couche réseau (stubGlobal("fetch") historique,
    // fixtures AxiosError pour les erreurs rejetées par httpGet) sans émettre
    // de trafic — la règle vise le code provider, pas les fixtures.
    files: ["src/providers/**/*.test.{ts,tsx}"],
    rules: {
      "no-restricted-syntax": "off",
      "no-restricted-imports": "off",
    },
  },
];

export default eslintConfig;
