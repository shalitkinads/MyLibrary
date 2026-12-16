import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn, type ChildProcess } from 'node:child_process';
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { PGLiteSocketServer } from '@electric-sql/pglite-socket';
import ExcelJS from 'exceljs';
test('HTTP: вход, защита, CRUD, издания, изображения, библиография и атомарный импорт', {timeout:120000}, async()=>{
 const temp=await mkdtemp(path.join(os.tmpdir(),'library-integration-'));
 const externalBase=process.env.LIBRARY_TEST_BASE;
 if(externalBase&&process.env.LIBRARY_ALLOW_TEST_WRITES!=='isolated')throw new Error('HTTP tests create records. Set LIBRARY_ALLOW_TEST_WRITES=isolated only for a disposable test instance.');
 const database=externalBase?null:await PGlite.create();if(database)for(const file of (await readdir('db')).filter(f=>f.endsWith('.sql')).sort())await database.exec(await readFile(`db/${file}`,'utf8'));
 const socket=database?new PGLiteSocketServer({db:database,host:'127.0.0.1',port:55439}):null;if(socket)await socket.start();
 let child:ChildProcess|undefined;let logs='';const base=externalBase||'http://127.0.0.1:3149';let cookie='';
 async function start(){if(externalBase)return;child=spawn(process.execPath,['node_modules/next/dist/bin/next','start','--hostname','127.0.0.1','--port','3149'],{env:{...process.env,NEXT_TELEMETRY_DISABLED:'1',DB_HOST:'127.0.0.1',DB_PORT:'55439',DB_NAME:'postgres',DB_USER:'postgres',DB_PASSWORD:'postgres',UPLOAD_DIR:temp},stdio:['ignore','pipe','pipe']});child.stdout?.on('data',d=>logs+=d);child.stderr?.on('data',d=>logs+=d);
  for(let i=0;i<100;i++){try{const r=await fetch(`${base}/api/session`);if(r.ok)return;}catch{}await new Promise(r=>setTimeout(r,200));}throw new Error(`Server did not start: ${logs}`);
 }
 async function stop(){if(child&&child.exitCode===null){const exited=new Promise<void>(resolve=>child!.once('exit',()=>resolve()));child.kill('SIGTERM');await exited;}}
 async function request(route:string,method='GET',body?:any,origin=base){
  // Profile edits carry the revision read by a client; stale-revision tests pass their token explicitly.
  if(method==='PUT'&&/^authors\/[a-f0-9-]+$/.test(route)&&body&&body.expected_revision===undefined){const current=await(await request('catalog')).json();body={...body,expected_revision:current.authors.find((a:any)=>a.id===route.split('/')[1])?.revision};}

  const response=await fetch(`${base}/api/${route}`,{method,headers:{...(cookie?{Cookie:cookie}:{}),...(method==='GET'?{}:{Origin:origin}),...(body instanceof FormData?{}:{'Content-Type':'application/json'})},body:body===undefined?undefined:body instanceof FormData?body:JSON.stringify(body)});
  return response;
 }
 try{
  await start();assert.equal((await(await request('session')).json()).configured,false,'Only run tests against a fresh disposable library');assert.equal((await request('catalog')).status,401);assert.equal((await request('files/test.png')).status,401);
  assert.equal((await request('isbn-check?isbn=9780306406157')).status,401);
  assert.equal((await request('session','POST',{setup:true,password:'Temporary-test-12345'},'http://evil.test')).status,403);
  let response=await request('session','POST',{setup:true,password:'Temporary-test-12345'});assert.equal(response.status,200,await response.clone().text());cookie=response.headers.get('set-cookie')!.split(';')[0];
  assert.match(response.headers.get('set-cookie')!,/HttpOnly/i);assert.match(response.headers.get('set-cookie')!,/SameSite=strict/i);
  assert.equal((await request('isbn-check?isbn=9780306406158')).status,400);
  assert.equal((await request('session','POST',{setup:true,password:'Second-password-123'})).status,409);
  const draft={title:'Тестовая книга',authors:['Автор Т.'],genres:['Роман'],themes:['Проза'],reading:'read',editions:[{status:'owned',publisher:'Первое'},{status:'wanted',publisher:'Второе'}]};
  response=await request('books','POST',draft);assert.equal(response.status,200,await response.clone().text());const {id}=await response.json();
  let catalog=await(await request('catalog')).json();let book=catalog.books.find((b:any)=>b.id===id);assert.equal(book.editions.length,2);assert.equal(book.reading,'read');assert.equal(catalog.authors.length,1);
  assert.equal((await fetch(`${base}/authors/${catalog.authors[0].id}`)).status,200);
  const update={...book,authors:book.authors.map((a:any)=>a.name),expected_updated_at:book.updated_at,reading:'reading'};
  assert.equal((await request(`books/${id}`,'PUT',update)).status,200);
  assert.equal((await request(`books/${id}`,'PUT',update)).status,409);
  assert.equal((await request(`books/${id}`,'PUT',{...update,cover:'javascript:alert(1)'})).status,400);
  const form=new FormData();form.set('file',new File([Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jSeUAAAAASUVORK5CYII=','base64')],'cover.png',{type:'image/png'}));
  response=await request('upload','POST',form);assert.equal(response.status,200);const image=(await response.json()).url;
  const img=await fetch(base+image,{headers:{Cookie:cookie}});assert.equal(img.status,200);assert.equal(img.headers.get('content-type'),'image/png');
  assert.equal((await fetch(base+image)).status,401);
  const bad=new FormData();bad.set('file',new File(['<svg onload="alert(1)"></svg>'],'x.png',{type:'image/png'}));assert.equal((await request('upload','POST',bad)).status,400);
  const aid=catalog.authors[0].id;
  assert.equal((await request(`authors/${aid}`,'PUT',{name:'Автор Т.',birth_date:'1891',death_date:'1940-03-10',website:'https://example.org/author'})).status,200);
  let updatedAuthor=(await(await request('catalog')).json()).authors.find((a:any)=>a.id===aid);
  assert.equal(updatedAuthor.birth_date,'1891');assert.equal(updatedAuthor.death_date,'1940-03-10');assert.equal(updatedAuthor.website,'https://example.org/author');
  assert.equal((await request(`authors/${aid}`,'PUT',{name:'Автор Т.',bio:'Новая биография'})).status,200);
  updatedAuthor=(await(await request('catalog')).json()).authors.find((a:any)=>a.id===aid);
  assert.equal(updatedAuthor.birth_date,'1891');assert.equal(updatedAuthor.death_date,'1940-03-10');assert.equal(updatedAuthor.website,'https://example.org/author');
  assert.equal((await request(`authors/${aid}`,'PUT',{...updatedAuthor,website:'javascript:alert(1)'})).status,400);
  assert.equal((await request(`authors/${aid}`,'PUT',{...updatedAuthor,website:''})).status,200);
  assert.equal((await(await request('catalog')).json()).authors.find((a:any)=>a.id===aid).website,'');
  assert.equal((await request(`authors/${aid}`,'PUT',{name:'Автор Т.',birth_date:'1950'})).status,400);
  assert.equal((await request(`authors/${aid}`,'PUT',{name:'Автор Т.',birth_date:'1900-02-29'})).status,400);
  assert.equal((await request(`authors/${aid}`,'PUT',{name:'Автор Т.',birth_date:'1891-05-15',death_date:'1940'})).status,200);
  updatedAuthor=(await(await request('catalog')).json()).authors.find((a:any)=>a.id===aid);
  assert.equal(updatedAuthor.birth_date,'1891-05-15');assert.equal(updatedAuthor.death_date,'1940');
  assert.equal((await request(`authors/${aid}`,'PUT',{name:'Автор Т.',birth_date:null,death_date:null})).status,200);
  updatedAuthor=(await(await request('catalog')).json()).authors.find((a:any)=>a.id===aid);
  assert.equal(updatedAuthor.birth_date,null);assert.equal(updatedAuthor.death_date,null);
  response=await request(`authors/${aid}/bibliography`,'POST',{title:'Другая книга',year:'1990',cover:'',external_key:''});assert.equal(response.status,200);const bid=(await response.json()).id;
  assert.equal((await(await request('catalog')).json()).books.length,1);
  assert.equal((await request(`bibliography/${bid}/add`,'POST',{})).status,200);assert.equal((await request(`bibliography/${bid}/add`,'POST',{})).status,200);
  assert.equal((await(await request('catalog')).json()).books.length,2);
  const workbook=new ExcelJS.Workbook();const sheet=workbook.addWorksheet('Психология');sheet.addRow(['Автор','Название','Год издания оригинал','Страна','Об авторе','Раздел']);sheet.addRow(['Новый Автор','Из импорта',1976,'СССР','Биография','Психология']);sheet.addRow(['Автор Новый','Из импорта',1976]);
  for(const c of ['A3','B3'])sheet.getCell(c).fill={type:'pattern',pattern:'solid',fgColor:{argb:'FFD9EAD3'}};
  const xlsx=new FormData();xlsx.set('file',new File([await workbook.xlsx.writeBuffer() as ArrayBuffer],'test.xlsx'));
  response=await request('imports','POST',xlsx);assert.equal(response.status,200,await response.clone().text());const batch=await response.json();assert.equal(batch.rows.length,2);assert.equal(batch.rows[0].reading,'unread');assert.equal(batch.rows[1].reading,'read');assert.ok(batch.rows[1].warnings.length);
  const decisions=batch.rows.map((r:any,i:number)=>({key:r.key,title:r.title,authors:r.authors,reading:r.reading,status:r.status,action:i?'merge':'import',target:i?batch.rows[0].key:undefined,acknowledged:false}));
  assert.equal((await request(`imports/${batch.id}/commit`,'POST',decisions)).status,400);
  assert.equal((await(await request('catalog')).json()).books.length,2,'неполный импорт должен полностью откатиться');
  decisions[1].acknowledged=true;response=await request(`imports/${batch.id}/commit`,'POST',decisions);assert.equal(response.status,200,await response.clone().text());assert.deepEqual(await response.json(),{imported:1,merged:1,skipped:0});
  assert.equal((await request(`imports/${batch.id}/commit`,'POST',decisions)).status,409);
  catalog=await(await request('catalog')).json();const imported=catalog.books.find((b:any)=>b.title==='Из импорта');assert.equal(imported.reading,'read');assert.equal(imported.original_year,'1976');assert.equal(imported.editions[0].year,'');assert.equal(imported.source_refs.length,2);assert.equal(imported.authors.length,1);
  const exported=await(await request('export')).json();assert.equal(exported.books.length,3);assert.equal(exported.password,undefined);assert.equal(exported.sessions,undefined);
  assert.equal((await fetch(`${base}/api/authors`,{method:'POST',headers:{'Content-Type':'application/json',Origin:base},body:JSON.stringify({name:'Без доступа'})})).status,401);
  assert.equal((await request('authors','POST',{name:'   '})).status,400);
  assert.equal((await request('authors','POST',{name:'Неверные даты',birth_date:'2000',death_date:'1900'})).status,400);
  response=await request('authors','POST',{name:'Самостоятельный Автор',bio:'Биография без книги',photo:image,website:'https://example.net/author',birth_date:'1891',death_date:'1940-03-10'});
  assert.equal(response.status,200);const standaloneId=(await response.json()).id;
  catalog=await(await request('catalog')).json();const standalone=catalog.authors.find((a:any)=>a.id===standaloneId);
  assert.equal(standalone.name,'Самостоятельный Автор');assert.equal(standalone.bio,'Биография без книги');assert.equal(standalone.photo,image);assert.equal(standalone.website,'https://example.net/author');
  assert.equal(standalone.birth_date,'1891');assert.equal(standalone.death_date,'1940-03-10');
  assert.equal(catalog.books.length,3);assert.ok(!catalog.books.some((b:any)=>b.authors.some((a:any)=>a.id===standaloneId)));
  assert.equal((await request('authors','POST',{name:'Автор Самостоятельный'})).status,409);
  assert.equal((await(await request('catalog')).json()).authors.length,catalog.authors.length);
  assert.equal((await fetch(`${base}/authors/${standaloneId}`)).status,200);
  assert.equal((await request(`authors/${standaloneId}`,'DELETE',undefined,'http://evil.test')).status,403);
  assert.equal((await request(`authors/${standaloneId}`,'DELETE')).status,200);
  assert.equal((await request(`authors/${standaloneId}`,'DELETE')).status,404);
  response=await request('books','POST',{...draft,title:'Книга с соавторами',reading:'unknown',authors:['Удаляемый автор','Сохраняемый соавтор'],editions:[{status:'owned'}]});
  assert.equal(response.status,200,await response.clone().text());const coauthoredId=(await response.json()).id;
  catalog=await(await request('catalog')).json();const victim=catalog.authors.find((a:any)=>a.name==='Удаляемый автор');
  assert.equal((await request(`authors/${victim.id}/bibliography`,'POST',{title:'Произведение автора',year:'',cover:'',external_key:''})).status,200);
  const beforeDeletion=catalog.books;const previousBook=beforeDeletion.find((b:any)=>b.id===coauthoredId);
  assert.equal((await request(`authors/${victim.id}`,'DELETE')).status,200);
  catalog=await(await request('catalog')).json();assert.ok(!catalog.authors.some((a:any)=>a.id===victim.id));
  assert.deepEqual(catalog.books.map((b:any)=>b.id).sort(),beforeDeletion.map((b:any)=>b.id).sort());
  for(const book of catalog.books){const previous=beforeDeletion.find((b:any)=>b.id===book.id);assert.deepEqual(book.editions,previous.editions);}
  assert.deepEqual(catalog.books.find((b:any)=>b.id===coauthoredId).authors.map((a:any)=>a.name),['Сохраняемый соавтор']);
  assert.equal((await request(`books/${coauthoredId}`,'PUT',{...previousBook,authors:previousBook.authors.map((a:any)=>a.name),expected_updated_at:previousBook.updated_at})).status,409);
  assert.ok(!(await(await request('export')).json()).bibliography.some((b:any)=>b.author_id===victim.id));
  assert.equal((await request(`books/${coauthoredId}`,'DELETE')).status,200);
  assert.equal((await request(`authors/${aid}`,'DELETE')).status,200);
  catalog=await(await request('catalog')).json();assert.equal(catalog.books.length,3);assert.ok(catalog.books.find((b:any)=>b.id===id).authors.length===0);
  await stop();await start();assert.equal((await(await request('catalog')).json()).books.length,3);assert.equal((await fetch(base+image,{headers:{Cookie:cookie}})).status,200);
  assert.equal((await request('session','DELETE')).status,200);assert.equal((await request('catalog')).status,401);
 }catch(error){console.error(logs);throw error;}
 finally{await stop();if(socket)await socket.stop();if(database)await database.close();await rm(temp,{recursive:true,force:true});}
});
