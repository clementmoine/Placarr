BEGIN;

-- Izneo's image CDN mirrors the old album JPEGs at the same path.
CREATE FUNCTION pg_temp.normalize_izneo_album_image_url(value text)
RETURNS text
LANGUAGE sql
IMMUTABLE
STRICT
AS $$
  SELECT regexp_replace(
    value,
    '^https?://www[.]izneo[.]com(?=/fr/images/album/[^/?#]+[.]jpe?g([?#]|$))',
    'https://image.izneo.com',
    'i'
  );
$$;

UPDATE "Item"
SET "imageUrl" = pg_temp.normalize_izneo_album_image_url("imageUrl"),
    "backgroundImageUrl" = pg_temp.normalize_izneo_album_image_url("backgroundImageUrl"),
    "backImageUrl" = pg_temp.normalize_izneo_album_image_url("backImageUrl"),
    "spineImageUrl" = pg_temp.normalize_izneo_album_image_url("spineImageUrl"),
    "cartTopImageUrl" = pg_temp.normalize_izneo_album_image_url("cartTopImageUrl")
WHERE "imageUrl" <> pg_temp.normalize_izneo_album_image_url("imageUrl")
   OR "backgroundImageUrl" <> pg_temp.normalize_izneo_album_image_url("backgroundImageUrl")
   OR "backImageUrl" <> pg_temp.normalize_izneo_album_image_url("backImageUrl")
   OR "spineImageUrl" <> pg_temp.normalize_izneo_album_image_url("spineImageUrl")
   OR "cartTopImageUrl" <> pg_temp.normalize_izneo_album_image_url("cartTopImageUrl");

UPDATE "Metadata"
SET "imageUrl" = pg_temp.normalize_izneo_album_image_url("imageUrl"),
    "heroImageUrl" = pg_temp.normalize_izneo_album_image_url("heroImageUrl")
WHERE "imageUrl" <> pg_temp.normalize_izneo_album_image_url("imageUrl")
   OR "heroImageUrl" <> pg_temp.normalize_izneo_album_image_url("heroImageUrl");

UPDATE "Attachment"
SET url = pg_temp.normalize_izneo_album_image_url(url)
WHERE url <> pg_temp.normalize_izneo_album_image_url(url);

DROP FUNCTION pg_temp.normalize_izneo_album_image_url(text);

COMMIT;
