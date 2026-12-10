-- Stockage par face (ADR-048, étape 6) : les trois colonnes d'images choisies
-- (dos, tranche, dessus de cartouche) sont copiées dans un JSON par face, qui
-- accueille aussi la tranche haute du livre et l'empreinte de la face affichée.
-- Les anciennes colonnes restent en place, figées et plus lues par le code :
-- leur suppression est une migration à part, après vérification.
BEGIN;

ALTER TABLE "Item" ADD COLUMN "faces" JSONB NOT NULL DEFAULT '{}';

UPDATE "Item"
SET "faces" = jsonb_strip_nulls(jsonb_build_object(
  'back', CASE WHEN NULLIF(btrim("backImageUrl"), '') IS NOT NULL
    THEN jsonb_build_object('url', btrim("backImageUrl")) END,
  'spine', CASE WHEN NULLIF(btrim("spineImageUrl"), '') IS NOT NULL
    THEN jsonb_build_object('url', btrim("spineImageUrl")) END,
  'end', CASE WHEN NULLIF(btrim("cartTopImageUrl"), '') IS NOT NULL
    THEN jsonb_build_object('url', btrim("cartTopImageUrl")) END
))
WHERE NULLIF(btrim("backImageUrl"), '') IS NOT NULL
   OR NULLIF(btrim("spineImageUrl"), '') IS NOT NULL
   OR NULLIF(btrim("cartTopImageUrl"), '') IS NOT NULL;

COMMIT;
