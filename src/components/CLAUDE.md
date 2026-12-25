# src/components — UI

shadcn (new-york, neutral, lucide) on Radix, Tailwind v4 (`src/app/globals.css`, no config file), `cn` from `src/lib/shared/utils.ts`.

| Folder    | Holds                                                     |
| --------- | --------------------------------------------------------- |
| `ui/`     | shadcn primitives — add with the shadcn CLI, keep generic |
| `admin/`  | admin panels, catalogue browser, foil playroom            |
| `modals/` | item, shelf, bulk, print, sealed and scan dialogs         |
| `scan/`   | capture parts and `useScanCapture*` hooks                 |
| `items/`  | bulk-selection UI                                         |
| root      | object renders, foil, scanner, navigation, cards          |

## Rules

- **Objects render only through `<PhysicalObject>`** (ADR-048). The support renders (`Cartridge3D`, `Disc3D`, `CaseBox3D`, `Book3D`, `Console3D`…) are imported nowhere else — ESLint enforces it. Use the `object-presentation` skill.
- **Text goes through `useLocale()`** (`src/lib/client/providers/LocaleProvider.tsx`): `t("section.key")`, key added to both `src/messages/en.json` and `fr.json` (see `TRANSLATIONS.md`). A missing key renders the key itself. Dates, numbers and amounts: `src/core/locale/intl.ts`.
- Shared hooks live in `src/lib/client/hooks/`, scan logic in `src/lib/client/scan/`. State and calls go to hooks, a tab or section is its own component, and a file stays under ~800 lines (still above: `PrintPickerModal`, `FoilPlayroom`, `QuickScanModal`, `ProvidersPanel`).
- Mobile first, and iPhone Safari is the real target: check there (or at the `mobile` preview size) before calling a UI change done. Scan work has hard memory rules — one reused canvas per loop, no full-size frame copies, camera released when the page is hidden: `docs/scan_mobile_memoire.md`.
- No provider id, game name or source host as a literal in a component: behaviour comes from what the item or the provider declares.
