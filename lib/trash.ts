import { transaction, db } from './db';
import { ApiError,duplicateKey } from './validation';

export async function trashBook(id:string) {
 return transaction(async c=>{
  await c.query('SELECT pg_advisory_xact_lock(481930)');
  const book=(await c.query('SELECT id FROM books WHERE id=$1 AND deleted_at IS NULL FOR UPDATE',[id])).rows[0];
  if(!book)throw new ApiError(404,'Книга не найдена');
  await c.query("UPDATE books SET deleted_at=clock_timestamp(),updated_at=clock_timestamp(),trash_links=COALESCE((SELECT jsonb_agg(id) FROM bibliography WHERE book_id=$1),'[]'::jsonb) WHERE id=$1",[id]);
  await c.query('UPDATE bibliography SET book_id=NULL WHERE book_id=$1',[id]);
  return {ok:true};
 });
}
export async function trashAuthor(id:string) {
 return transaction(async c=>{
  await c.query('SELECT pg_advisory_xact_lock(481930)');
  const a=await c.query('UPDATE authors SET deleted_at=clock_timestamp() WHERE id=$1 AND deleted_at IS NULL RETURNING id',[id]);
  if(!a.rowCount)throw new ApiError(404,'Автор не найден');
  await c.query('UPDATE books SET updated_at=clock_timestamp() WHERE deleted_at IS NULL AND id IN (SELECT book_id FROM book_authors WHERE author_id=$1)',[id]);
  return {ok:true};
 });
}
export async function trashItems() {
 return (await db.query(`SELECT id,title AS name,'book' AS kind,deleted_at FROM books WHERE deleted_at IS NOT NULL
  UNION ALL SELECT id,name,'author' AS kind,deleted_at FROM authors WHERE deleted_at IS NOT NULL ORDER BY deleted_at DESC`)).rows;
}
export async function restoreTrash(id:string,kind:'book'|'author') {
 return transaction(async c=>{
  await c.query('SELECT pg_advisory_xact_lock(481930)');
  if(kind==='author') {
   if(!(await c.query('UPDATE authors SET deleted_at=NULL WHERE id=$1 AND deleted_at IS NOT NULL RETURNING id',[id])).rowCount)throw new ApiError(404,'Автор не найден в корзине');
   await c.query('UPDATE books SET updated_at=clock_timestamp() WHERE deleted_at IS NULL AND id IN (SELECT book_id FROM book_authors WHERE author_id=$1)',[id]);
  } else {
   const b=(await c.query('SELECT title,trash_links FROM books WHERE id=$1 AND deleted_at IS NOT NULL FOR UPDATE',[id])).rows[0];
   if(!b)throw new ApiError(404,'Книга не найдена в корзине');
   const names=(await c.query('SELECT a.name FROM authors a JOIN book_authors ba ON ba.author_id=a.id WHERE ba.book_id=$1',[id])).rows.map(a=>a.name);
   const identity=duplicateKey(b.title,names);
   const candidates=(await c.query(`SELECT b.id,b.title,coalesce(jsonb_agg(a.name) FILTER (WHERE a.id IS NOT NULL),'[]') AS names FROM books b LEFT JOIN book_authors ba ON ba.book_id=b.id LEFT JOIN authors a ON a.id=ba.author_id WHERE b.deleted_at IS NULL GROUP BY b.id`)).rows;
   const duplicate=candidates.find(book=>duplicateKey(book.title,book.names)===identity);
   if(duplicate)throw new ApiError(409,'Книга «'+duplicate.title+'» уже есть в каталоге. Исходная запись сохранена в корзине; проверьте обе карточки перед восстановлением.',{duplicate_book_id:duplicate.id});

   const restored=await c.query('UPDATE authors SET deleted_at=NULL WHERE deleted_at IS NOT NULL AND id IN (SELECT author_id FROM book_authors WHERE book_id=$1) RETURNING id',[id]);
   if(restored.rows.length)await c.query('UPDATE books SET updated_at=clock_timestamp() WHERE deleted_at IS NULL AND id IN (SELECT book_id FROM book_authors WHERE author_id=ANY($1::uuid[]))',[restored.rows.map(a=>a.id)]);
   await c.query('UPDATE books SET deleted_at=NULL,updated_at=clock_timestamp(),trash_links=\'[]\'::jsonb WHERE id=$1',[id]);
   await c.query('UPDATE bibliography SET book_id=$1 WHERE id=ANY($2::uuid[]) AND book_id IS NULL',[id,b.trash_links]);
  }
  return {ok:true};
 });
}
