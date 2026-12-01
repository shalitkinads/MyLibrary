import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp,readFile,readdir,rm,writeFile } from 'node:fs/promises';
import { spawn,type ChildProcess } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import { gzipSync,gunzipSync } from 'node:zlib';
import tar from 'tar-stream';
import { PGlite } from '@electric-sql/pglite';
import { PGLiteSocketServer } from '@electric-sql/pglite-socket';
async function unpack(bytes:Buffer){const extract=tar.extract();const result:{name:string;body:Buffer;type?:string}[]=[];const done=new Promise<void>((resolve,reject)=>{extract.on('entry',(h,s,next)=>{const chunks:Buffer[]=[];s.on('data',b=>chunks.push(Buffer.from(b as Uint8Array)));s.on('end',()=>{result.push({name:h.name,body:Buffer.concat(chunks),type:h.type});next();});});extract.on('finish',resolve);extract.on('error',reject);});extract.end(gunzipSync(bytes));await done;return result;}
async function archive(entries:{name:string;body:Buffer;type?:string}[]){const pack=tar.pack();const chunks:Buffer[]=[];const finished=new Promise<Buffer>((resolve,reject)=>{pack.on('data',b=>chunks.push(Buffer.from(b as Uint8Array)));pack.on('end',()=>resolve(gzipSync(Buffer.concat(chunks))));pack.on('error',reject);});for(const entry of entries)await new Promise<void>((resolve,reject)=>pack.entry({name:entry.name,type:(entry.type||'file') as any,linkname:entry.type==='symlink'?'../../outside':undefined},entry.body,e=>e?reject(e):resolve()));pack.finalize();return finished;}
test('Избранное, корзина со связями, полная копия и безопасное восстановление через HTTP',{timeout:120000},async()=>{
 const temporary=await mkdtemp(path.join(os.tmpdir(),'library-recovery-'));const database=await PGlite.create();
 for(const file of (await readdir('db')).filter(f=>f.endsWith('.sql')).sort())await database.exec(await readFile('db/'+file,'utf8'));
 const socket=new PGLiteSocketServer({db:database,host:'127.0.0.1',port:55441});await socket.start();
 let child:ChildProcess|undefined,logs='',cookie='';const base='http://127.0.0.1:3151';
 async function start(){child=spawn(process.execPath,['node_modules/next/dist/bin/next','start','--hostname','127.0.0.1','--port','3151'],{env:{...process.env,DB_HOST:'127.0.0.1',DB_PORT:'55441',DB_NAME:'postgres',DB_USER:'postgres',DB_PASSWORD:'postgres',DB_PASSWORD_FILE:'',UPLOAD_DIR:path.join(temporary,'uploads'),BACKUP_DIR:path.join(temporary,'backups')},stdio:['ignore','pipe','pipe']});child.stdout?.on('data',b=>logs+=b);child.stderr?.on('data',b=>logs+=b);for(let i=0;i<100;i++){try{if((await fetch(base+'/api/session')).ok)return;}catch{}await new Promise(r=>setTimeout(r,200));}throw new Error(logs);}
 async function stop(){if(child&&child.exitCode===null){const done=new Promise<void>(r=>child!.once('exit',()=>r()));child.kill('SIGTERM');await done;}}
 async function request(route:string,method='GET',body?:any){
  // Profile edits carry the revision read by a client; stale-revision tests pass their token explicitly.
  if(method==='PUT'&&/^authors\/[a-f0-9-]+$/.test(route)&&body&&body.expected_revision===undefined){const current=await(await request('catalog')).json();body={...body,expected_revision:current.authors.find((a:any)=>a.id===route.split('/')[1])?.revision};}
return fetch(base+'/api/'+route,{method,headers:{Cookie:cookie,...(method==='GET'?{}:{Origin:base}),...(body instanceof FormData?{}:{'Content-Type':Buffer.isBuffer(body)?'application/octet-stream':'application/json'})},body:body===undefined?undefined:body instanceof FormData?body:Buffer.isBuffer(body)?new Uint8Array(body):JSON.stringify(body)});}
 async function json(route:string,method='GET',body?:any){const res=await request(route,method,body);assert.equal(res.status,200,route+': '+await res.clone().text());return res.json();}
 const preview=(bytes:Buffer)=>json('backups/preview','POST',bytes);
 try{
  await start();assert.equal((await request('backups')).status,401);assert.equal((await request('trash')).status,401);
  const login=await request('session','POST',{setup:true,password:'Recovery-preview-123'});assert.equal(login.status,200);cookie=login.headers.get('set-cookie')!.split(';')[0];
  const imageBytes=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jSeUAAAAASUVORK5CYII=','base64');const form=new FormData();form.set('file',new File([imageBytes],'photo.png',{type:'image/png'}));const image=(await json('upload','POST',form)).url;
  const aid=(await json('authors','POST',{name:'Проверяемый Автор',bio:'Исходная биография',photo:image,website:'https://example.org',birth_date:'1900',death_date:'1980-03-01'})).id;
  const bid=(await json('books','POST',{title:'Книга с двумя изданиями',authors:['Проверяемый Автор','Соавтор'],genres:['Роман'],themes:['Проза'],reading:'read',notes:'Исходная заметка',cover:image,editions:[{status:'owned',cover:image,isbn:'123'},{status:'wanted',cover:image}]})).id;
  let favoriteBook=(await json('catalog')).books.find((b:any)=>b.id===bid);assert.equal(favoriteBook.is_favorite,false);
  const editionIds=favoriteBook.editions.map((e:any)=>e.id).sort();
  await json(`books/${bid}/favorite`,'PUT',{favorite:true});favoriteBook=(await json('catalog')).books.find((b:any)=>b.id===bid);assert.equal(favoriteBook.is_favorite,true);assert.deepEqual(favoriteBook.editions.map((e:any)=>e.id).sort(),editionIds);
  const {is_favorite:oldFavorite,...legacyBook}=favoriteBook;
  await json(`books/${bid}`,'PUT',{...legacyBook,authors:favoriteBook.authors.map((a:any)=>a.name),expected_updated_at:favoriteBook.updated_at});assert.equal((await json('catalog')).books.find((b:any)=>b.id===bid).is_favorite,true);
  assert.equal((await request(`books/${bid}/favorite`,'PUT',{favorite:'true'})).status,400);
  await json(`authors/${aid}/favorite`,'PUT',{favorite:true});let catalog=await json('catalog');let author=catalog.authors.find((a:any)=>a.id===aid);assert.equal(author.is_favorite,true);
  const {is_favorite,...legacy}=author;await json(`authors/${aid}`,'PUT',legacy);assert.equal((await json('catalog')).authors.find((a:any)=>a.id===aid).is_favorite,true);
  assert.equal((await request(`authors/${aid}/favorite`,'PUT',{favorite:'true'})).status,400);
  await json(`authors/${aid}`,'DELETE');catalog=await json('catalog');assert.ok(!catalog.authors.some((a:any)=>a.id===aid));let book=catalog.books.find((b:any)=>b.id===bid);assert.deepEqual(book.authors.map((a:any)=>a.name),['Соавтор']);assert.equal(book.editions.length,2);
  await json(`books/${bid}`,'PUT',{...book,authors:book.authors.map((a:any)=>a.name),expected_updated_at:book.updated_at});
  await json(`trash/${aid}/restore`,'POST',{kind:'author'});catalog=await json('catalog');author=catalog.authors.find((a:any)=>a.id===aid);assert.equal(author.is_favorite,true);assert.equal(author.photo,image);assert.equal(author.birth_date,'1900');assert.equal(author.bio,'Исходная биография');assert.equal(catalog.books.find((b:any)=>b.id===bid).authors.length,2);
  const bibliographyId=(await json(`authors/${aid}/bibliography`,'POST',{title:'Связанная книга',year:'',cover:image,external_key:''})).id;const linked=(await json(`bibliography/${bibliographyId}/add`,'POST',{})).id;
  await json(`books/${linked}`,'DELETE');assert.equal((await json(`authors/${aid}/bibliography`)).find((b:any)=>b.id===bibliographyId).book_id,null);
  await json(`trash/${linked}/restore`,'POST',{kind:'book'});assert.equal((await json(`authors/${aid}/bibliography`)).find((b:any)=>b.id===bibliographyId).book_id,linked);
  await json(`books/${bid}`,'DELETE');await json(`authors/${aid}`,'DELETE');assert.equal((await json('trash')).length,2);
  await json(`trash/${bid}/restore`,'POST',{kind:'book'});catalog=await json('catalog');assert.ok(catalog.authors.some((a:any)=>a.id===aid));assert.equal(catalog.books.find((b:any)=>b.id===bid).authors.length,2);assert.equal(catalog.trashCount,0);
  await json(`books/${linked}`,'DELETE'); // The archive must include recoverable records too.
  const backup=await json('backups','POST',{});const downloaded=await request(`backups/${backup.id}/download`);assert.equal(downloaded.status,200);const bytes=Buffer.from(await downloaded.arrayBuffer());const entries=await unpack(bytes);assert.ok(entries.some(e=>e.name==='uploads/'+image.slice(11)));
  const raw=JSON.parse(entries.find(e=>e.name==='manifest.json')!.body.toString());assert.equal(raw.data.authors.find((a:any)=>a.id===aid).is_favorite,true);assert.ok(raw.data.books.find((b:any)=>b.id===linked).deleted_at);assert.ok(!('settings' in raw.data));assert.equal(raw.data.books.find((b:any)=>b.id===bid).is_favorite,true);
  const legacyArchive={...raw,data:{...raw.data,books:raw.data.books.map(({is_favorite,...b}:any)=>b)}};await preview(await archive(entries.map(e=>e.name==='manifest.json'?{...e,body:Buffer.from(JSON.stringify(legacyArchive))}:e)));
  const staged=await preview(bytes);await json(`authors/${aid}/favorite`,'PUT',{favorite:false});assert.equal((await request(`backups/${staged.id}/restore`,'POST',{confirm:true,expected_catalog_hash:staged.expected_catalog_hash})).status,409);
  const fresh=await preview(bytes);await json(`backups/${fresh.id}/restore`,'POST',{confirm:true,expected_catalog_hash:fresh.expected_catalog_hash});catalog=await json('catalog');assert.equal(catalog.authors.find((a:any)=>a.id===aid).is_favorite,true);assert.equal(catalog.books.find((b:any)=>b.id===bid).notes,'Исходная заметка');assert.equal(catalog.books.find((b:any)=>b.id===bid).is_favorite,true);assert.ok((await json('trash')).some((t:any)=>t.id===linked));assert.ok((await json('backups')).some((b:any)=>b.kind==='before-restore'));
  const returned=await request(image.slice(5));assert.deepEqual(Buffer.from(await returned.arrayBuffer()),imageBytes);
  const collision=await preview(bytes);const originalPath=path.join(temporary,'uploads',image.slice(11));const otherBytes=Buffer.concat([imageBytes,Buffer.from([0])]);await writeFile(originalPath,otherBytes);
  const unchanged=JSON.stringify(await json('catalog'));assert.equal((await request(`backups/${collision.id}/restore`,'POST',{confirm:true,expected_catalog_hash:collision.expected_catalog_hash})).status,409);assert.equal(JSON.stringify(await json('catalog')),unchanged);assert.deepEqual(await readFile(originalPath),otherBytes);await writeFile(originalPath,imageBytes);
  const before=JSON.stringify(await json('catalog'));
  const corrupt=entries.map(e=>e.name.startsWith('uploads/')?{...e,body:Buffer.from('corrupt image')}:e);assert.equal((await request('backups/preview','POST',await archive(corrupt))).status,400);
  assert.equal((await request('backups/preview','POST',await archive([{name:'../outside',body:Buffer.from('no')}]))).status,400);
  assert.equal((await request('backups/preview','POST',await archive([{name:'uploads/'+image.slice(11),body:Buffer.alloc(0),type:'symlink'}]))).status,400);
  const invalid={...raw,data:{...raw.data,book_authors:[{book_id:'00000000-0000-4000-8000-000000000001',author_id:aid}]}};assert.equal((await request('backups/preview','POST',await archive(entries.map(e=>e.name==='manifest.json'?{...e,body:Buffer.from(JSON.stringify(invalid))}:e)))).status,400);
  assert.equal(JSON.stringify(await json('catalog')),before,'Invalid archives never change catalog data');
  await database.exec('DELETE FROM bibliography;DELETE FROM editions;DELETE FROM book_authors;DELETE FROM books;DELETE FROM authors;');await rm(path.join(temporary,'uploads'),{recursive:true,force:true});
  const empty=await preview(bytes);assert.equal(empty.current.books,0);await json(`backups/${empty.id}/restore`,'POST',{confirm:true,expected_catalog_hash:empty.expected_catalog_hash});assert.deepEqual(Buffer.from(await (await request(image.slice(5))).arrayBuffer()),imageBytes);assert.ok((await json('catalog')).books.some((b:any)=>b.id===bid));
  await stop();await start();assert.ok((await json('backups')).some((b:any)=>b.id===backup.id));assert.equal((await json('catalog')).authors.find((a:any)=>a.id===aid).is_favorite,true);
 }finally{await stop();await socket.stop();await database.close();await rm(temporary,{recursive:true,force:true});}
});
