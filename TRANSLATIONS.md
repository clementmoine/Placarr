# Traductions (i18n)

L'interface existe en anglais et en français. La langue n'est pas dans
l'URL : elle est choisie dans le menu utilisateur
(`src/components/UserNav.tsx`) et retenue par le navigateur ; l'anglais est
la langue par défaut.

## Où sont les choses

| Fichier                                        | Rôle                                                            |
| ---------------------------------------------- | --------------------------------------------------------------- |
| `src/messages/en.json`, `src/messages/fr.json` | Les textes, rangés par écran (`common`, `shelves`, `items`…)    |
| `src/core/locale/i18n.ts`                      | `getMessages`, `resolveMessage` (lecture d'une clé)             |
| `src/lib/client/providers/LocaleProvider.tsx`  | `useLocale()` : `t`, `locale`, `changeLocale`                   |
| `src/lib/client/hooks/useTranslations.ts`      | Raccourci pour un composant qui ne veut que `t`                 |
| `src/core/locale/intl.ts`                      | Dates, nombres et montants (`formatAppDate`, `formatAppNumber`) |

## Dans un composant

```tsx
import { useLocale } from "@/lib/client/providers/LocaleProvider";

export function Exemple() {
  const { t } = useLocale();
  return <h1>{t("shelves.title")}</h1>;
}
```

## Ajouter un texte

1. Ajouter la clé dans `src/messages/en.json` **et** dans
   `src/messages/fr.json`, au même endroit.
2. L'appeler par `t("section.cle")`.

Une clé absente s'affiche telle quelle à l'écran (`section.cle`) : c'est le
signe d'un oubli. `fr.json` est typé contre `en.json`, donc une clé qui
manque en français casse `pnpm exec tsc --noEmit` ; aucune vérification ne
signale une clé en trop.

## Ce qui ne passe pas par ces fichiers

Les titres, descriptions et noms venus des sources ne sont pas traduits ici :
leur langue est une donnée de la fiche, choisie par
`src/core/locale/preference.ts`. Aucun `"fr"` écrit en dur dans le core.
