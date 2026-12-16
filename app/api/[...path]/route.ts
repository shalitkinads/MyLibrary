import { NextRequest, NextResponse } from 'next/server';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { db, transaction } from '@/lib/db';
import { authState, requireAuth, checkOrigin, login, logout } from '@/lib/auth';
import { trashBook, trashAuthor, trashItems, restoreTrash } from '@/lib/trash';
import { backupRoutes } from '@/lib/backups';
import { imageResponse } from '@/lib/image-response';
import { allBooks, emptyBook, ensureAuthor, saveBook } from '@/lib/catalog';
import { ApiError, authorKey, authorSchema, bibliographySchema, bookSchema, duplicateKey, normalize } from '@/lib/validation';
import { parseWorkbook } from '@/lib/import';
import { localImage, saveImage, uploadDir } from '@/lib/media';
import { external, lookup, metadata, textValue } from '@/lib/metadata';
import { checkFantlabIsbn } from '@/lib/fantlab-isbn';
import type { ImportRow } from '@/lib/types';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
const uuid = z.string().uuid();
async function handle(request: NextRequest, context: { params: Promise<{ path: string[] }> }) {
 try {
  const parts = (await context.params).path; const [resource, id, action] = parts; const method=request.method;
  if (method !== 'GET') checkOrigin(request);
  if (!(resource==='backups' && id==='preview' && method==='POST') && Number(request.headers.get('content-length') || 0) > 12 * 1024 * 1024) throw new ApiError(413,'Файл или запрос больше 12 МБ');
  let result: unknown;
  if (resource === 'session') {
    if(method==='GET') result=await authState();
    else if(method==='POST') result=await login(request);
    else if(method==='DELETE') result=await logout();
    else throw new ApiError(405,'Метод не поддерживается');
    return NextResponse.json(result);
  }
  await requireAuth();
  if(resource==='isbn-check' && method==='GET' && !id) return NextResponse.json(await checkFantlabIsbn(request.nextUrl.searchParams.get('isbn') || ''));
  if(resource==='backups')return await backupRoutes(request,id,action);
  if(resource==='trash' && method==='GET' && !id)result=await trashItems();
  else if(resource==='trash' && method==='POST' && action==='restore'){uuid.parse(id);const body=z.object({kind:z.enum(['book','author'])}).parse(await request.json());result=await restoreTrash(id,body.kind);}
  else if (resource === 'catalog' && method==='GET') {
    result = { books: await allBooks(), authors:(await db.query('SELECT * FROM authors WHERE deleted_at IS NULL ORDER BY name')).rows,trashCount:Number((await db.query('SELECT (SELECT count(*) FROM books WHERE deleted_at IS NOT NULL)+(SELECT count(*) FROM authors WHERE deleted_at IS NOT NULL) AS count')).rows[0].count) };
  } else if(resource==='books' && method==='PUT' && action==='favorite'){
    uuid.parse(id);const body=z.object({favorite:z.boolean()}).parse(await request.json());
    const updated=await db.query('UPDATE books SET is_favorite=$2 WHERE id=$1 AND deleted_at IS NULL RETURNING id',[id,body.favorite]);if(!updated.rowCount)throw new ApiError(404,'Книга не найдена');result={ok:true};
  } else if (resource==='books' && !action && ['POST','PUT'].includes(method)) {
    if (method==='PUT') uuid.parse(id);
    const body = bookSchema.parse(await request.json());
    if(method==='PUT')body.is_favorite=undefined;
    const imageCache=new Map<string,string>();
    const materialize=async(url:string)=>{if(!imageCache.has(url))imageCache.set(url,await localImage(url));return imageCache.get(url)!;};
    body.cover=await materialize(body.cover);
    for (const e of body.editions) e.cover=await materialize(e.cover);
    result={ id: await saveBook(body,method==='PUT'?id:undefined) };
  } else if (resource==='books' && method==='DELETE') {
    uuid.parse(id);result=await trashBook(id);
  } else if (resource==='authors' && method==='DELETE' && id && !action) {
    uuid.parse(id);
    result=await trashAuthor(id);
  } else if(resource==='authors' && method==='PUT' && action==='favorite'){
    uuid.parse(id);const body=z.object({favorite:z.boolean()}).parse(await request.json());
    const updated=await db.query('UPDATE authors SET is_favorite=$2 WHERE id=$1 AND deleted_at IS NULL RETURNING id',[id,body.favorite]);if(!updated.rowCount)throw new ApiError(404,'Автор не найден');result={ok:true};
  } else if (resource==='authors' && method==='POST' && !id) {
    const body=authorSchema.parse(await request.json());const newId=randomUUID();
    body.photo=await localImage(body.photo);
    await db.query('INSERT INTO authors(id,name,name_key,bio,photo,external_key,birth_date,death_date,website,is_favorite) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)',[newId,body.name,authorKey(body.name),body.bio,body.photo,body.external_key,body.birth_date??null,body.death_date??null,body.website??'',body.is_favorite??false]);
    result={id:newId};
  } else if (resource==='authors' && method==='PUT' && !action) {
    uuid.parse(id); const body=authorSchema.parse(await request.json()); body.photo=await localImage(body.photo);
    result=await transaction(async client => {
      await client.query('SELECT pg_advisory_xact_lock(481930)');
      const previous=(await client.query('SELECT birth_date,death_date,website,is_favorite,revision FROM authors WHERE id=$1 AND deleted_at IS NULL FOR UPDATE',[id])).rows[0];
      if(!previous)throw new ApiError(404,'Автор не найден');
      if(body.expected_revision===undefined)throw new ApiError(409,'Обновите карточку автора перед сохранением. Сначала скопируйте несохранённый текст.');
      if(body.expected_revision!==previous.revision)throw new ApiError(409,'Карточка автора изменилась в другой вкладке. Скопируйте свой текст и откройте карточку заново.');
      const merged=authorSchema.parse({...body,is_favorite:body.is_favorite??previous.is_favorite,website:body.website===undefined?previous.website:body.website,birth_date:body.birth_date===undefined?previous.birth_date:body.birth_date,death_date:body.death_date===undefined?previous.death_date:body.death_date});
      await client.query('UPDATE authors SET name=$2,name_key=$3,bio=$4,photo=$5,external_key=$6,birth_date=$7,death_date=$8,website=$9,is_favorite=$10 WHERE id=$1',[id,merged.name,authorKey(merged.name),merged.bio,merged.photo,merged.external_key,merged.birth_date,merged.death_date,merged.website,merged.is_favorite]);
      return {ok:true};
    });
  } else if (resource==='authors' && action==='bibliography' && method==='GET') {
    uuid.parse(id); result=(await db.query('SELECT bi.* FROM bibliography bi JOIN authors a ON a.id=bi.author_id WHERE bi.author_id=$1 AND a.deleted_at IS NULL ORDER BY bi.title',[id])).rows;
  } else if (resource==='authors' && action==='bibliography' && method==='POST') {
    uuid.parse(id);if(!(await db.query('SELECT id FROM authors WHERE id=$1 AND deleted_at IS NULL',[id])).rowCount)throw new ApiError(404,'Автор не найден');const body=bibliographySchema.parse(await request.json()); const newId=randomUUID();
    await db.query('INSERT INTO bibliography(id,author_id,title,year,external_key,cover) VALUES ($1,$2,$3,$4,$5,$6)',[newId,id,body.title,body.year,body.external_key,await localImage(body.cover)]);result={id:newId};
  } else if (resource==='authors' && action==='discover' && method==='GET') {
    uuid.parse(id); const a=(await db.query('SELECT * FROM authors WHERE id=$1 AND deleted_at IS NULL',[id])).rows[0];if(!a)throw new ApiError(404,'Автор не найден');
    result=(await external(`/search/authors.json?q=${encodeURIComponent(a.name)}&limit=8`)).docs || [];
  } else if (resource==='authors' && action==='external' && method==='GET') {
    const key=request.nextUrl.searchParams.get('key') || '';if(!/^OL\d+A$/.test(key))throw new ApiError(400,'Некорректный автор');
    const offset=Math.max(0,Math.min(100000,Number(request.nextUrl.searchParams.get('offset'))||0));
    const author=await external(`/authors/${key}.json`);
    const works=await external(`/authors/${key}/works.json?limit=50&offset=${offset}`);
    result={name:author.name,bio:textValue(author.bio),photo:author.photos?.[0]>0?`https://covers.openlibrary.org/a/id/${author.photos[0]}-L.jpg`:'',external_key:key,
      entries:(works.entries||[]).map((w:any)=>({title:w.title,year:'',external_key:w.key,cover:w.covers?.[0]>0?`https://covers.openlibrary.org/b/id/${w.covers[0]}-L.jpg`:''})),next:works.links?.next?offset+50:null};
  } else if (resource==='bibliography' && action==='add' && method==='POST') {
    uuid.parse(id);result=await transaction(async c=>{
      const row=(await c.query('SELECT bi.*,a.name FROM bibliography bi JOIN authors a ON a.id=bi.author_id WHERE bi.id=$1 AND a.deleted_at IS NULL FOR UPDATE OF bi',[id])).rows[0];
      if(!row)throw new ApiError(404,'Произведение не найдено');if(row.book_id)return{id:row.book_id};
      await c.query('SELECT pg_advisory_xact_lock(481930)');
      const own=(await c.query('SELECT b.id,b.title FROM books b JOIN book_authors ba ON ba.book_id=b.id WHERE b.deleted_at IS NULL AND ba.author_id=$1',[row.author_id])).rows;
      const existing=own.find(b=>normalize(b.title)===normalize(row.title));
      if(existing){await c.query('UPDATE bibliography SET book_id=$2 WHERE id=$1',[id,existing.id]);return{id:existing.id,already_exists:true};}
      const bookId=await saveBook({...emptyBook(),title:row.title,authors:[row.name],original_year:row.year,cover:row.cover,
        editions:[{status:'wanted',cover:row.cover,external_key:row.external_key}]},undefined,c);
      await c.query('UPDATE bibliography SET book_id=$2 WHERE id=$1',[id,bookId]);return{id:bookId};
    });
  } else if (resource==='lookup' && method==='GET') {
    result=await lookup(request.nextUrl.searchParams.get('q')||'');
  } else if (resource==='metadata' && method==='GET') {
    result=await metadata(request.nextUrl.searchParams.get('key')||'',request.nextUrl.searchParams.get('edition')||undefined);
  } else if(resource==='upload' && method==='POST') {
    const form=await request.formData(); const file=form.get('file');
    if(!(file instanceof File))throw new ApiError(400,'Выберите изображение');
    result={url:await saveImage(Buffer.from(await file.arrayBuffer()))};
  } else if(['files','thumbnails'].includes(resource) && method==='GET') {
    return await imageResponse(request,id,resource==='thumbnails');
  } else if(resource==='imports' && method==='GET' && !id) {
    result=(await db.query('SELECT id,filename,created_at FROM import_batches WHERE committed_at IS NULL ORDER BY created_at DESC')).rows;
  } else if(resource==='imports' && method==='GET' && id) {
    uuid.parse(id);result=(await db.query('SELECT id,filename,rows,committed_at FROM import_batches WHERE id=$1',[id])).rows[0];if(!result)throw new ApiError(404,'Импорт не найден');
  } else if(resource==='imports' && method==='POST' && !id) {
    const form=await request.formData(); const file=form.get('file');
    if(!(file instanceof File)||!file.name.toLowerCase().endsWith('.xlsx'))throw new ApiError(400,'Выберите файл XLSX');
    if(file.size>10*1024*1024)throw new ApiError(413,'Максимальный размер таблицы — 10 МБ');
    let rows:ImportRow[];try{rows=await parseWorkbook(Buffer.from(await file.arrayBuffer()));}catch{throw new ApiError(400,'Не удалось прочитать XLSX. Проверьте формат и размер файла');}
    const existing=await allBooks(); const known=new Map(existing.map(b=>[duplicateKey(b.title,b.authors.map(a=>a.name)),b.id]));
    for(const row of rows){const match=known.get(duplicateKey(row.title,row.authors));if(match){row.duplicateOf=`book:${match}`;row.warnings.push('Такая книга уже есть в каталоге');}}
    const batchId=randomUUID();await db.query('INSERT INTO import_batches(id,filename,rows) VALUES ($1,$2,$3)',[batchId,file.name,JSON.stringify(rows)]);
    result={id:batchId,filename:file.name,rows};
  } else if(resource==='imports' && action==='commit' && method==='POST') {
    uuid.parse(id);
    const decisions=z.array(z.object({key:z.string(),action:z.enum(['import','skip','merge']),target:z.string().optional(),title:z.string().max(1000),authors:z.array(z.string().max(500)),reading:z.enum(['unknown','unread','reading','read']),status:z.enum(['owned','wanted','reference','unknown']),acknowledged:z.boolean()})).max(10000).parse(await request.json());
    result=await transaction(async c=>{
      const batch=(await c.query('SELECT * FROM import_batches WHERE id=$1 FOR UPDATE',[id])).rows[0];
      if(!batch)throw new ApiError(404,'Импорт не найден');if(batch.committed_at)throw new ApiError(409,'Этот импорт уже сохранён');
      const rows=batch.rows as ImportRow[];if(decisions.length!==rows.length||new Set(decisions.map(d=>d.key)).size!==rows.length)throw new ApiError(400,'Необходимо решение для каждой строки');
      const selected=new Map(decisions.map(d=>[d.key,d]));const created=new Map<string,string>();let imported=0,merged=0,skipped=0;
      for(const row of rows){
        const d=selected.get(row.key);if(!d)throw new ApiError(400,'Пропущено решение для строки');
        if(d.action==='skip'){skipped++;continue;}
        if(!d.title.trim()||!d.authors.length||d.authors.some(a=>!a.trim())||d.status==='unknown')throw new ApiError(400,`Строка ${row.sheet}:${row.row}: заполните название, автора и статус`);
        if(row.warnings.length&&!d.acknowledged)throw new ApiError(400,`Подтвердите разбор строки ${row.sheet}:${row.row}`);
        let bookId:string;
        if(d.action==='merge'){
          const target=d.target?.startsWith('book:')?d.target.slice(5):created.get(d.target||'');
          if(!target)throw new ApiError(400,'Выберите существующую книгу или предыдущую импортируемую строку для объединения');
          uuid.parse(target);bookId=target;
          const found=(await c.query('SELECT id FROM books WHERE id=$1 AND deleted_at IS NULL FOR UPDATE',[target])).rows[0];if(!found)throw new ApiError(404,'Книга для объединения не найдена');
          await c.query(`UPDATE books SET themes=ARRAY(SELECT DISTINCT unnest(themes || $2::text[])), reading=$3,
            notes=concat_ws(E'\n',nullif(notes,''),nullif($4,'')),updated_at=clock_timestamp() WHERE id=$1`,[target,row.themes,d.reading,row.notes]);
          // Different ownership states are distinct unresolved editions, never silently collapsed.
          const same=await c.query('SELECT id FROM editions WHERE book_id=$1 AND link=$2 AND status=$3',[target,row.link,d.status]);
          if(!same.rowCount)await c.query('INSERT INTO editions(id,book_id,link,status) VALUES ($1,$2,$3,$4)',[randomUUID(),target,row.link,d.status]);
          for(const name of d.authors){const aid=await ensureAuthor(c,name);await c.query('INSERT INTO book_authors VALUES ($1,$2) ON CONFLICT DO NOTHING',[target,aid]);}
          merged++;
        }else{
          bookId=await saveBook({...emptyBook(),title:d.title,authors:d.authors,original_year:row.original_year,country:row.country,themes:row.themes,reading:d.reading,notes:row.notes,editions:[{status:d.status,link:row.link}]},undefined,c);imported++;
        }
        for(const name of d.authors)await ensureAuthor(c,name,d.authors.length===1?row.author_bio:'');
        const ref={sheet:row.sheet,row:row.row,original_title:row.title,original_authors:row.authors,original_year:row.original_year,country:row.country,author_bio:row.author_bio,themes:row.themes,notes:row.notes,link:row.link};
        await c.query("UPDATE books SET source_refs=source_refs || $2::jsonb WHERE id=$1",[bookId,JSON.stringify([ref])]);created.set(row.key,bookId);
      }
      await c.query('UPDATE import_batches SET committed_at=now() WHERE id=$1',[id]);return{imported,merged,skipped};
    });
  } else if(resource==='export' && method==='GET') {
    // A catalog export is intentionally not an authentication/database backup.
    result={version:1,exportedAt:new Date().toISOString(),books:await allBooks(),authors:(await db.query('SELECT * FROM authors WHERE deleted_at IS NULL')).rows,bibliography:(await db.query('SELECT bi.* FROM bibliography bi JOIN authors a ON a.id=bi.author_id WHERE a.deleted_at IS NULL')).rows};
    return new NextResponse(JSON.stringify(result,null,2),{headers:{'Content-Type':'application/json; charset=utf-8','Content-Disposition':'attachment; filename="library-catalog.json"','Cache-Control':'no-store'}});
  } else throw new ApiError(404,'Страница не найдена');
  return NextResponse.json(result);
 }catch(error){
  if(error instanceof ApiError)return NextResponse.json({error:error.message,...error.details},{status:error.status});
  if(error instanceof z.ZodError)return NextResponse.json({error:error.issues.map(i=>`${i.path.join('.')}: ${i.message}`).join('; ')},{status:400});
  if((error as {code?:string})?.code==='23505')return NextResponse.json({error:'Такая запись уже существует. Проверьте имя автора или повтор данных'},{status:409});
  console.error(error);return NextResponse.json({error:'Не удалось выполнить действие. Проверьте подключение к базе и повторите попытку'},{status:500});
 }
}
export { handle as GET, handle as POST, handle as PUT, handle as DELETE };
