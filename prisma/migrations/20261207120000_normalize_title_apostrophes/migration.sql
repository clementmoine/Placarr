BEGIN;

CREATE FUNCTION placarr_normalize_apostrophes(value text)
RETURNS text
LANGUAGE sql
IMMUTABLE
STRICT
PARALLEL SAFE
AS $$
  SELECT translate(value, '‘’', repeat(chr(39), 2));
$$;

CREATE OR REPLACE FUNCTION placarr_fold(t text)
RETURNS text
LANGUAGE sql
IMMUTABLE
PARALLEL SAFE
AS $$
  SELECT lower(public.unaccent(placarr_normalize_apostrophes(coalesce(t, ''))));
$$;

CREATE FUNCTION placarr_normalize_item_name()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.name := placarr_normalize_apostrophes(NEW.name);
  NEW."skuName" := placarr_normalize_apostrophes(NEW."skuName");
  RETURN NEW;
END;
$$;

CREATE FUNCTION placarr_normalize_metadata_titles()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.title := placarr_normalize_apostrophes(NEW.title);
  NEW.aliases := placarr_normalize_apostrophes(NEW.aliases);
  RETURN NEW;
END;
$$;

CREATE TRIGGER placarr_normalize_item_name
BEFORE INSERT OR UPDATE OF name, "skuName" ON "Item"
FOR EACH ROW EXECUTE FUNCTION placarr_normalize_item_name();

CREATE TRIGGER placarr_normalize_metadata_titles
BEFORE INSERT OR UPDATE OF title, aliases ON "Metadata"
FOR EACH ROW EXECUTE FUNCTION placarr_normalize_metadata_titles();

UPDATE "Item"
SET name = placarr_normalize_apostrophes(name),
    "skuName" = placarr_normalize_apostrophes("skuName")
WHERE name ~ '[‘’]' OR "skuName" ~ '[‘’]';

UPDATE "Metadata"
SET title = placarr_normalize_apostrophes(title),
    aliases = placarr_normalize_apostrophes(aliases)
WHERE title ~ '[‘’]' OR aliases ~ '[‘’]';

COMMIT;
