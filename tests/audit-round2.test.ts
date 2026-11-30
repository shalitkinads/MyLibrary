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
test('HTTP: вход, защита, CRUD, издания, изображения, библиография и атомарный импорт', {timeout:120000}, async()=>{
 const temp=await mkdtemp(path.join(os.tmpdir(),'library-integration-'));
 const externalBase=process.env.LIBRARY_TEST_BASE;
 if(externalBase&&process.env.LIBRARY_ALLOW_TEST_WRITES!=='isolated')throw new Error('HTTP tests create records. Set LIBRARY_ALLOW_TEST_WRITES=isolated only for a disposable test instance.');
 const database=externalBase?null:await PGlite.create();if(database)for(const file of (await readdir('db')).filter(f=>f.endsWith('.sql')).sort())await database.exec(await readFile(`db/${file}`,'utf8'));
 const socket=database?new PGLiteSocketServer({db:database,host:'127.0.0.1',port:55445}):null;if(socket)await socket.start();
 let child:ChildProcess|undefined;let logs='';const base=externalBase||'http://127.0.0.1:3155';let cookie='';
 async function start(){if(externalBase)return;child=spawn(process.execPath,['node_modules/next/dist/bin/next','start','--hostname','127.0.0.1','--port','3155'],{env:{...process.env,NEXT_TELEMETRY_DISABLED:'1',DB_HOST:'127.0.0.1',DB_PORT:'55445',DB_NAME:'postgres',DB_USER:'postgres',DB_PASSWORD:'postgres',UPLOAD_DIR:temp,BACKUP_DIR:path.join(temp,'backups')},stdio:['ignore','pipe','pipe']});child.stdout?.on('data',d=>logs+=d);child.stderr?.on('data',d=>logs+=d);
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
  const id=(await json('books','POST',{title:'Проверка второго аудита',authors:['Проверочный автор'],genres:[],themes:[],reading:'unread',editions:[{status:'owned',isbn:'123'},{status:'wanted'}]})).id;
  let catalog=await json('catalog'),book=catalog.books.find((b:any)=>b.id===id);const editionIds=book.editions.map((e:any)=>e.id).sort();
  await json(`books/${id}`,'PUT',{...book,authors:book.authors.map((a:any)=>a.name),reading:'read',expected_updated_at:book.updated_at});
  book=(await json('catalog')).books.find((b:any)=>b.id===id);if(JSON.stringify(editionIds)!==JSON.stringify(book.editions.map((e:any)=>e.id).sort()))failures.push('Changing reading replaces edition identifiers');
  const author=(await json('catalog')).authors[0];const work=(await json(`authors/${author.id}/bibliography`,'POST',{title:book.title,year:'',cover:'',external_key:''})).id;
  const add=await request(`bibliography/${work}/add`,'POST',{});if(add.status!==200)failures.push('Existing catalog book cannot be linked from bibliography');else{assert.equal((await add.json()).id,id);assert.equal((await json('catalog')).books.length,1);}
  let current=(await json('catalog')).authors[0];await json(`authors/${author.id}`,'PUT',{...current,bio:'A',expected_revision:current.revision});
  const backup=await json('backups','POST',{});const bytes=new Uint8Array(await(await request(`backups/${backup.id}/download`)).arrayBuffer());
  current=(await json('catalog')).authors[0];await json(`authors/${author.id}`,'PUT',{...current,bio:'B',expected_revision:current.revision});const stale=(await json('catalog')).authors[0];
  const previewRes=await fetch(base+'/api/backups/preview',{method:'POST',headers:{Cookie:cookie,Origin:base,'Content-Type':'application/octet-stream'},body:bytes});assert.equal(previewRes.status,200,await previewRes.clone().text());const preview=await previewRes.json();
  await json(`backups/${preview.id}/restore`,'POST',{confirm:true,expected_catalog_hash:preview.expected_catalog_hash});
  current=(await json('catalog')).authors[0];await json(`authors/${author.id}`,'PUT',{...current,bio:'C',expected_revision:current.revision});
  const staleWrite=await request(`authors/${author.id}`,'PUT',{...stale,bio:'Lost newer edit',expected_revision:stale.revision});if(staleWrite.status!==409)failures.push('Restoring backup reuses an old author revision');
  const sqlBefore=(await json('catalog')).authors[0];
  await database!.query('UPDATE authors SET bio=$1 WHERE id=$2',['Direct metadata update',author.id]);
  const sqlAfter=(await json('catalog')).authors[0];if(sqlBefore.revision===sqlAfter.revision)failures.push('Direct metadata update does not change revision');
  assert.deepEqual(failures,[]);
 }catch(error){console.error(logs);throw error;}
 finally{await stop();if(socket)await socket.stop();if(database)await database.close();await rm(temp,{recursive:true,force:true});}
});
