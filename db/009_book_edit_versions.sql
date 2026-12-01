CREATE OR REPLACE FUNCTION bump_book_updated_at() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF (to_jsonb(NEW)-'is_favorite'-'updated_at') IS DISTINCT FROM (to_jsonb(OLD)-'is_favorite'-'updated_at') OR NEW.updated_at IS DISTINCT FROM OLD.updated_at THEN
  NEW.updated_at:=GREATEST(clock_timestamp(),OLD.updated_at+interval '1 millisecond',NEW.updated_at);
 END IF;
 RETURN NEW;
END;
$$;
CREATE TRIGGER books_edit_version BEFORE UPDATE ON books FOR EACH ROW EXECUTE FUNCTION bump_book_updated_at();
CREATE OR REPLACE FUNCTION touch_related_book() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP='DELETE' THEN
  UPDATE books SET updated_at=clock_timestamp() WHERE id=OLD.book_id;
 ELSE
  UPDATE books SET updated_at=clock_timestamp() WHERE id=NEW.book_id;
  IF TG_OP='UPDATE' AND OLD.book_id IS DISTINCT FROM NEW.book_id THEN
   UPDATE books SET updated_at=clock_timestamp() WHERE id=OLD.book_id;
  END IF;
 END IF;
 RETURN NULL;
END;
$$;
CREATE TRIGGER edition_book_version AFTER INSERT OR UPDATE OR DELETE ON editions FOR EACH ROW EXECUTE FUNCTION touch_related_book();
CREATE TRIGGER authors_link_book_version AFTER INSERT OR UPDATE OR DELETE ON book_authors FOR EACH ROW EXECUTE FUNCTION touch_related_book();
CREATE OR REPLACE FUNCTION touch_author_books() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NEW.name IS DISTINCT FROM OLD.name THEN
  UPDATE books SET updated_at=clock_timestamp() WHERE id IN (SELECT book_id FROM book_authors WHERE author_id=NEW.id);
 END IF;
 RETURN NULL;
END;
$$;
CREATE TRIGGER author_name_book_version AFTER UPDATE ON authors FOR EACH ROW EXECUTE FUNCTION touch_author_books();
