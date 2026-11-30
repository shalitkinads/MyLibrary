CREATE SEQUENCE IF NOT EXISTS author_revision_clock AS integer MINVALUE 1 START WITH 2;
SELECT setval('author_revision_clock',GREATEST(1000000,(SELECT last_value FROM author_revision_clock),(SELECT coalesce(max(revision),1) FROM authors)),true);
ALTER TABLE authors ALTER COLUMN revision SET DEFAULT nextval('author_revision_clock');
UPDATE authors SET revision=nextval('author_revision_clock');
CREATE OR REPLACE FUNCTION bump_author_revision() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF ROW(NEW.name,NEW.name_key,NEW.bio,NEW.photo,NEW.website,NEW.birth_date,NEW.death_date,NEW.external_key) IS DISTINCT FROM ROW(OLD.name,OLD.name_key,OLD.bio,OLD.photo,OLD.website,OLD.birth_date,OLD.death_date,OLD.external_key) THEN
  NEW.revision:=nextval('author_revision_clock');
 ELSE NEW.revision:=OLD.revision;
 END IF;
 RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS authors_revision_changed ON authors;
CREATE TRIGGER authors_revision_changed BEFORE UPDATE ON authors FOR EACH ROW EXECUTE FUNCTION bump_author_revision();
