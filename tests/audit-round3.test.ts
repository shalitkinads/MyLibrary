import test from 'node:test';
import sharp from 'sharp';
import assert from 'node:assert/strict';
import { spawn, type ChildProcess } from 'node:child_process';
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { PGLiteSocketServer } from '@electric-sql/pglite-socket';
import ExcelJS from 'exceljs';
test('Третий аудит: версии книг, переименование автора, повторы и восстановление', {timeout:120000}, async()=>{
 const temp=await mkdtemp(path.join(os.tmpdir(),'library-integration-'));
 const externalBase=process.env.LIBRARY_TEST_BASE;
 if(externalBase&&process.env.LIBRARY_ALLOW_TEST_WRITES!=='isolated')throw new Error('HTTP tests create records. Set LIBRARY_ALLOW_TEST_WRITES=isolated only for a disposable test instance.');
 const database=externalBase?null:await PGlite.create();if(database)for(const file of (await readdir('db')).filter(f=>f.endsWith('.sql')).sort())await database.exec(await readFile(`db/${file}`,'utf8'));
 const socket=database?new PGLiteSocketServer({db:database,host:'127.0.0.1',port:55446}):null;if(socket)await socket.start();
 let child:ChildProcess|undefined;let logs='';const base=externalBase||'http://127.0.0.1:3156';let cookie='';
 async function start(){if(externalBase)return;child=spawn(process.execPath,['node_modules/next/dist/bin/next','start','--hostname','127.0.0.1','--port','3156'],{env:{...process.env,NEXT_TELEMETRY_DISABLED:'1',DB_HOST:'127.0.0.1',DB_PORT:'55446',DB_NAME:'postgres',DB_USER:'postgres',DB_PASSWORD:'postgres',UPLOAD_DIR:temp,BACKUP_DIR:path.join(temp,'backups')},stdio:['ignore','pipe','pipe']});child.stdout?.on('data',d=>logs+=d);child.stderr?.on('data',d=>logs+=d);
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
  assert.equal((await request('session','POST',{setup:true,password:'Temporary-test-12345'},'http://evil.test')).status,403);
  let response=await request('session','POST',{setup:true,password:'Temporary-test-12345'});assert.equal(response.status,200,await response.clone().text());cookie=response.headers.get('set-cookie')!.split(';')[0];
  assert.match(response.headers.get('set-cookie')!,/HttpOnly/i);assert.match(response.headers.get('set-cookie')!,/SameSite=strict/i);
  assert.equal((await request('session','POST',{setup:true,password:'Second-password-123'})).status,409);
  const failures:string[]=[];
  const json=async(route:string,method='GET',body?:any)=>{const res=await request(route,method,body);assert.equal(res.status,200,await res.clone().text());return res.json();};
  const create=async(title:string,author:string)=>(await json('books','POST',{title,authors:[author],genres:[],themes:[],reading:'unread',editions:[{status:'wanted'}]})).id;
  const read=async(id:string)=>(await json('catalog')).books.find((b:any)=>b.id===id);
  const payload=(b:any)=>({...b,authors:b.authors.map((a:any)=>a.name),expected_updated_at:b.updated_at});
  const first=await create('Безверсийное сохранение','Автор первого теста');const old=await read(first);
  const noToken=payload(old);delete noToken.expected_updated_at;
  if((await request(`books/${first}`,'PUT',{...noToken,notes:'Слепое обновление'})).status!==409)failures.push('Book update without version overwrites existing data');
  const second=await create('Переименование автора','Исходное имя автора');const beforeRename=await read(second),author=beforeRename.authors[0];
  await json(`authors/${author.id}`,'PUT',{...author,name:'Новое имя автора',expected_revision:author.revision});
  const staleRename=await request(`books/${second}`,'PUT',{...payload(beforeRename),notes:'Несохранённый текст'});
  if(staleRename.status!==409)failures.push('Stale book edit recreates renamed author');
  const dup=await create('Повторные имена авторов','Автор повторов');
  const dupe=await request('books','POST',{...payload(await read(dup)),authors:['Автор повторов','повторов Автор']});
  if(dupe.status!==409)failures.push('Repeated equivalent author names bypass duplicate detection');
  const trash=await create('Возврат из корзины','Автор корзины');await json(`books/${trash}`,'DELETE');
  await create('Возврат из корзины','Автор корзины');
  if((await request(`trash/${trash}/restore`,'POST',{kind:'book'})).status!==409)failures.push('Trash restoration creates duplicate book');
  else {assert.ok((await json('trash')).some((b:any)=>b.id===trash));assert.equal((await json('catalog')).books.filter((b:any)=>b.title==='Возврат из корзины').length,1);}
  const archived=await create('Устаревшая вкладка после архива','Автор архива');const archivedDraft=await read(archived);
  const backup=await json('backups','POST',{}),bytes=new Uint8Array(await(await request(`backups/${backup.id}/download`)).arrayBuffer());
  await json(`books/${archived}`,'PUT',{...payload(archivedDraft),notes:'Новее архива'});
  const previewRes=await fetch(base+'/api/backups/preview',{method:'POST',headers:{Cookie:cookie,Origin:base,'Content-Type':'application/octet-stream'},body:bytes});assert.equal(previewRes.status,200);const preview=await previewRes.json();
  await json(`backups/${preview.id}/restore`,'POST',{confirm:true,expected_catalog_hash:preview.expected_catalog_hash});
  if((await request(`books/${archived}`,'PUT',{...payload(archivedDraft),notes:'Старая вкладка перезаписала архив'})).status!==409)failures.push('Archive restores old book edit token');
  const favoriteId=await create('Любимая книга и черновик','Автор избранного'),favoriteDraft=await read(favoriteId);
  await json(`books/${favoriteId}/favorite`,'PUT',{favorite:true});
  const favoriteSave=await request(`books/${favoriteId}`,'PUT',{...payload(favoriteDraft),notes:'Правка без сброса избранного'});
  if(favoriteSave.status!==200)failures.push('Favorite toggle blocks an unrelated book edit');
  else assert.equal((await read(favoriteId)).is_favorite,true,'Stale form must not reset favorite');
  if(database){const beforeSql=await read(favoriteId);await database.query('UPDATE editions SET translator=$1 WHERE book_id=$2',['Проверка прямого обновления',favoriteId]);assert.notEqual((await read(favoriteId)).updated_at,beforeSql.updated_at,'Edition changes must invalidate book forms');}
  assert.deepEqual(failures,[]);
 }catch(error){console.error(logs);throw error;}
 finally{await stop();if(socket)await socket.stop();if(database)await database.close();await rm(temp,{recursive:true,force:true});}
});
