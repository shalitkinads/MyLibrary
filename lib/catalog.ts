import { randomUUID } from 'node:crypto';
import type { PoolClient } from 'pg';
import { db, transaction } from './db';
import { authorKey, bookSchema, duplicateKey, ApiError } from './validation';
import type { Book } from './types';
export async function allBooks(): Promise<Book[]> {
  const { rows } = await db.query(`SELECT b.*,
    COALESCE((SELECT jsonb_agg(a ORDER BY a.name) FROM authors a JOIN book_authors ba ON ba.author_id=a.id WHERE ba.book_id=b.id AND a.deleted_at IS NULL),'[]') AS authors,
    COALESCE((SELECT jsonb_agg(e ORDER BY e.id) FROM editions e WHERE e.book_id=b.id),'[]') AS editions
    FROM books b WHERE b.deleted_at IS NULL ORDER BY b.created_at DESC`);
  return rows;
}
export async function ensureAuthor(client: PoolClient, name: string, bio = '') {
  const key = authorKey(name);
  const result = await client.query(`INSERT INTO authors(id,name,name_key,bio) VALUES ($1,$2,$3,$4)
    ON CONFLICT(name_key) DO UPDATE SET bio=CASE WHEN authors.bio='' THEN EXCLUDED.bio ELSE authors.bio END WHERE authors.deleted_at IS NULL RETURNING id`, [randomUUID(), name.trim(), key, bio]);
  if(!result.rows[0])throw new ApiError(409,'Автор «'+name+'» находится в корзине. Сначала восстановите его.');
  return result.rows[0].id as string;
}
export async function saveBook(raw: unknown, id?: string, client?: PoolClient): Promise<string> {
  const input = bookSchema.parse(raw);
  input.authors=[...new Map(input.authors.map(name=>[authorKey(name),name])).values()];
  const run = async (c: PoolClient) => {
    await c.query('SELECT pg_advisory_xact_lock(481930)');
    const bookId = id || randomUUID();
    if (id) {
      const found = (await c.query('SELECT updated_at,is_favorite FROM books WHERE id=$1 AND deleted_at IS NULL FOR UPDATE', [id])).rows[0];
      if (!found) throw new ApiError(404, 'Книга не найдена');
      if (!input.expected_updated_at || new Date(found.updated_at).getTime() !== new Date(input.expected_updated_at).getTime()) throw new ApiError(409, 'Книга изменилась в другой вкладке или после восстановления. Скопируйте свой текст и откройте карточку заново');
    }
    const identity=duplicateKey(input.title,input.authors);
    const candidates=(await c.query(`SELECT b.id,b.title,coalesce(jsonb_agg(a.name) FILTER (WHERE a.id IS NOT NULL),'[]') AS names FROM books b LEFT JOIN book_authors ba ON ba.book_id=b.id LEFT JOIN authors a ON a.id=ba.author_id AND a.deleted_at IS NULL WHERE b.deleted_at IS NULL AND b.id<>$1 GROUP BY b.id`,[bookId])).rows;
    const duplicate=candidates.find(b=>duplicateKey(b.title,b.names)===identity);
    if(duplicate)throw new ApiError(409,'Книга «'+duplicate.title+'» уже есть в каталоге. Новое издание можно добавить в её карточку.',{duplicate_book_id:duplicate.id});
    const values = [bookId, input.title, input.synopsis, input.original_year, input.country, [...new Set(input.genres)], [...new Set(input.themes)], input.reading, input.series, input.series_number, input.notes, input.cover, input.is_collection,input.is_favorite??false];
    await c.query(`INSERT INTO books(id,title,synopsis,original_year,country,genres,themes,reading,series,series_number,notes,cover,is_collection,is_favorite)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)
      ON CONFLICT(id) DO UPDATE SET title=$2,synopsis=$3,original_year=$4,country=$5,genres=$6,themes=$7,reading=$8,series=$9,series_number=$10,notes=$11,cover=$12,is_collection=$13,is_favorite=COALESCE($15,books.is_favorite),updated_at=clock_timestamp()`, [...values,input.is_favorite??null]);
    await c.query('DELETE FROM book_authors WHERE book_id=$1 AND author_id IN (SELECT id FROM authors WHERE deleted_at IS NULL)', [bookId]);
    for (const name of [...new Set(input.authors)]) {
      const authorId = await ensureAuthor(c, name);
      await c.query('INSERT INTO book_authors VALUES ($1,$2) ON CONFLICT DO NOTHING', [bookId, authorId]);
    }
    const suppliedIds=input.editions.map(e=>e.id).filter((id):id is string=>!!id);
    if(new Set(suppliedIds).size!==suppliedIds.length)throw new ApiError(400,'Одно издание повторяется в форме.');
    const existing=(await c.query('SELECT id,book_id FROM editions WHERE id=ANY($1::uuid[])',[suppliedIds])).rows;
    if(existing.some(e=>e.book_id!==bookId))throw new ApiError(400,'Это издание относится к другой книге.');
    const known=new Set(existing.map(e=>e.id));const kept:string[]=[];
    for(const e of input.editions){
      const editionId=e.id&&known.has(e.id)?e.id:randomUUID();kept.push(editionId);
      await c.query(`INSERT INTO editions(id,book_id,publisher,year,translator,isbn,cover,link,status,external_key)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
        ON CONFLICT(id) DO UPDATE SET publisher=$3,year=$4,translator=$5,isbn=$6,cover=$7,link=$8,status=$9,external_key=$10`,[editionId,bookId,e.publisher,e.year,e.translator,e.isbn,e.cover,e.link,e.status,e.external_key]);
    }
    await c.query('DELETE FROM editions WHERE book_id=$1 AND NOT(id=ANY($2::uuid[]))',[bookId,kept]);
    return bookId;
  };
  return client ? run(client) : transaction(run);
}
export function emptyBook() {
  return { title: '', authors: [] as string[], synopsis: '', original_year: '', country: '', genres: [] as string[], themes: [] as string[], reading: 'unknown' as const, series: '', series_number: '', notes: '', cover: '', is_collection: false, editions: [] };
}
