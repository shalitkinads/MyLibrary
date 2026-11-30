import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { authorSchema } from '../lib/validation';
import { PGlite } from '@electric-sql/pglite';
test('PostgreSQL-схема: издания независимы, ссылки библиографии переживают удаление книги, транзакция откатывается',async()=>{
 const db=new PGlite();
 try{
  await db.exec(await readFile('db/001_initial.sql','utf8'));
  const b=randomUUID(),a=randomUUID();
  await db.query("INSERT INTO authors(id,name,name_key) VALUES ($1,'Автор','автор')",[a]);
  await db.exec(await readFile('db/002_author_life_dates.sql','utf8'));
  const migrated=(await db.query<{name:string;birth_date:string|null;death_date:string|null}>('SELECT name,birth_date,death_date FROM authors WHERE id=$1',[a])).rows[0];
  assert.deepEqual(migrated,{name:'Автор',birth_date:null,death_date:null});
  await db.query('UPDATE authors SET birth_date=$2,death_date=$3 WHERE id=$1',[a,'1891','1940-03-10']);
  const dates=(await db.query<{birth_date:string;death_date:string}>('SELECT birth_date,death_date FROM authors WHERE id=$1',[a])).rows[0];
  assert.deepEqual(dates,{birth_date:'1891',death_date:'1940-03-10'});
  await db.query("INSERT INTO books(id,title,reading) VALUES ($1,'Книга','read')",[b]);
  await db.query('INSERT INTO book_authors VALUES ($1,$2)',[b,a]);
  for(const status of ['owned','wanted'])await db.query('INSERT INTO editions(id,book_id,status) VALUES ($1,$2,$3)',[randomUUID(),b,status]);
  const data=await db.query<{count:number}>('SELECT count(*)::int AS count FROM editions WHERE book_id=$1',[b]);assert.equal(data.rows[0].count,2);
  const reading=await db.query<{reading:string}>('SELECT reading FROM books WHERE id=$1',[b]);assert.equal(reading.rows[0].reading,'read');
  await db.query("INSERT INTO bibliography(id,author_id,title,book_id) VALUES ($1,$2,'Книга',$3)",[randomUUID(),a,b]);
  await assert.rejects(()=>db.transaction(async tx=>{await tx.query("UPDATE books SET title='Сбой' WHERE id=$1",[b]);throw new Error('abort');}));
  assert.equal((await db.query<{title:string}>('SELECT title FROM books WHERE id=$1',[b])).rows[0].title,'Книга');
  await db.query('DELETE FROM books WHERE id=$1',[b]);assert.equal((await db.query<{count:number}>('SELECT count(*)::int AS count FROM editions')).rows[0].count,0);
  assert.equal((await db.query<{book_id:string|null}>('SELECT book_id FROM bibliography')).rows[0].book_id,null);
  // Reapplying the schema does not destroy persisted records.
  await db.exec(await readFile('db/001_initial.sql','utf8'));assert.equal((await db.query<{count:number}>('SELECT count(*)::int AS count FROM authors')).rows[0].count,1);
 }finally{await db.close();}
});

test('Сайт автора: только HTTP(S), пустое значение и отсутствие поля допустимы',()=>{
 for(const website of ['https://example.org/about','http://example.org',''])assert.equal(authorSchema.parse({name:'Автор',website}).website,website);
 assert.equal(authorSchema.parse({name:'Автор'}).website,undefined);
 for(const website of ['javascript:alert(1)','data:text/html,hello','/api/files/test.jpg','https://','https://user:password@example.org'])assert.equal(authorSchema.safeParse({name:'Автор',website}).success,false);
});
test('Миграция сайта сохраняет старого автора и поддерживает очистку ссылки',async()=>{
 const db=new PGlite();
 try{
  await db.exec(await readFile('db/001_initial.sql','utf8'));
  const id=randomUUID();await db.query("INSERT INTO authors(id,name,name_key,bio,photo) VALUES ($1,'Автор','автор','Биография','/api/files/photo.jpg')",[id]);
  await db.exec(await readFile('db/004_author_website.sql','utf8'));
  assert.deepEqual((await db.query('SELECT website,bio,photo FROM authors WHERE id=$1',[id])).rows[0],{website:'',bio:'Биография',photo:'/api/files/photo.jpg'});
  await db.query('UPDATE authors SET website=$2 WHERE id=$1',[id,'https://example.org/']);
  assert.equal((await db.query<{website:string}>('SELECT website FROM authors WHERE id=$1',[id])).rows[0].website,'https://example.org/');
  await db.query("UPDATE authors SET website='' WHERE id=$1",[id]);
  assert.equal((await db.query<{website:string}>('SELECT website FROM authors WHERE id=$1',[id])).rows[0].website,'');
 }finally{await db.close();}
});

test('Миграция избранного и корзины сохраняет существующие записи',async()=>{
 const db=new PGlite();try{
  for(const file of ['001_initial.sql','002_author_life_dates.sql','003_author_profile_sources.sql','004_author_website.sql'])await db.exec(await readFile('db/'+file,'utf8'));
  const aid=randomUUID(),bid=randomUUID();await db.query("INSERT INTO authors(id,name,name_key,bio,photo) VALUES ($1,'Автор','автор','Биография','/api/files/photo.jpg')",[aid]);await db.query("INSERT INTO books(id,title,notes) VALUES ($1,'Книга','Заметка')",[bid]);await db.query('INSERT INTO book_authors VALUES ($1,$2)',[bid,aid]);
  await db.exec(await readFile('db/005_favorites_and_trash.sql','utf8'));
  assert.deepEqual((await db.query('SELECT bio,photo,is_favorite,deleted_at FROM authors WHERE id=$1',[aid])).rows[0],{bio:'Биография',photo:'/api/files/photo.jpg',is_favorite:false,deleted_at:null});
  assert.deepEqual((await db.query('SELECT title,notes,deleted_at,trash_links FROM books WHERE id=$1',[bid])).rows[0],{title:'Книга',notes:'Заметка',deleted_at:null,trash_links:[]});
  assert.equal((await db.query('SELECT * FROM book_authors')).rows.length,1);
 }finally{await db.close();}
});
