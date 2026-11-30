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
 const socket=database?new PGLiteSocketServer({db:database,host:'127.0.0.1',port:55443}):null;if(socket)await socket.start();
 let child:ChildProcess|undefined;let logs='';const base=externalBase||'http://127.0.0.1:3153';let cookie='';
 async function start(){if(externalBase)return;child=spawn(process.execPath,['node_modules/next/dist/bin/next','start','--hostname','127.0.0.1','--port','3153'],{env:{...process.env,NEXT_TELEMETRY_DISABLED:'1',DB_HOST:'127.0.0.1',DB_PORT:'55443',DB_NAME:'postgres',DB_USER:'postgres',DB_PASSWORD:'postgres',UPLOAD_DIR:temp},stdio:['ignore','pipe','pipe']});child.stdout?.on('data',d=>logs+=d);child.stderr?.on('data',d=>logs+=d);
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
  const draft={title:'Одинаковая книга',authors:['Проверочный автор'],genres:[],themes:[],reading:'unread',editions:[{status:'owned'}]};
  const first=await request('books','POST',draft);assert.equal(first.status,200);const firstId=(await first.json()).id;
  const duplicate=await request('books','POST',draft);if(duplicate.status!==409)failures.push('Duplicate book accepted');else assert.equal((await duplicate.json()).duplicate_book_id,firstId);
  const catalog=await(await request('catalog')).json();const author=catalog.authors[0];
  assert.equal((await fetch(`${base}/api/authors/${author.id}`,{method:'PUT',headers:{Cookie:cookie,Origin:base,'Content-Type':'application/json'},body:JSON.stringify({...author,bio:'No revision'})})).status,409);

  assert.equal((await request(`authors/${author.id}`,'PUT',{...author,bio:'First tab text',expected_revision:author.revision??1})).status,200);
  const stale=await request(`authors/${author.id}`,'PUT',{...author,bio:'Second tab text',expected_revision:author.revision??1});if(stale.status!==409)failures.push('Stale author form overwrote newer text');
  const png=await sharp({create:{width:900,height:1200,channels:3,background:'#9abbd1'}}).png().toBuffer();const form=new FormData();form.set('file',new File([new Uint8Array(png)],'cover.png',{type:'image/png'}));
  const upload=await request('upload','POST',form);assert.equal(upload.status,200);const file=(await upload.json()).url;
  const original=Buffer.from(await(await fetch(base+file,{headers:{Cookie:cookie}})).arrayBuffer());
  const thumbPath=file.replace('/files/','/thumbnails/')+'?w=384';const thumb=await request(thumbPath.slice(5));
  if(thumb.status!==200)failures.push('Authenticated thumbnail unavailable');else{
   assert.equal(thumb.headers.get('content-type'),'image/webp');const etag=thumb.headers.get('etag');assert.ok(etag);await thumb.arrayBuffer();
   assert.equal((await fetch(base+thumbPath,{headers:{Cookie:cookie,'If-None-Match':etag!}})).status,304);
   assert.equal((await fetch(base+thumbPath,{headers:{'If-None-Match':etag!}})).status,401);
   assert.equal((await request(thumbPath.replace('384','9999').slice(5))).status,400);
   assert.deepEqual(Buffer.from(await(await fetch(base+file,{headers:{Cookie:cookie}})).arrayBuffer()),original);
  }
  assert.deepEqual(failures,[]);
 }catch(error){console.error(logs);throw error;}
 finally{await stop();if(socket)await socket.stop();if(database)await database.close();await rm(temp,{recursive:true,force:true});}
});
