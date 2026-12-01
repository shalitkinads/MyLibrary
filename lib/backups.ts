import { createHash, randomUUID } from 'node:crypto';
import { createReadStream, createWriteStream, constants } from 'node:fs';
import { mkdir, readdir, readFile, writeFile, stat, lstat, copyFile, rm } from 'node:fs/promises';
import path from 'node:path';
import { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { createGzip, createGunzip } from 'node:zlib';
import tar from 'tar-stream';
import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import type { PoolClient } from 'pg';
import { db, transaction } from './db';
import { ApiError, authorKey, authorSchema, bookSchema, editionSchema, bibliographySchema } from './validation';
import { uploadDir,imageExtension } from './media';

const tables=['authors','books','editions','book_authors','bibliography'] as const;
type Table=typeof tables[number];
type Row=Record<string,any>;
export type Snapshot=Record<Table,Row[]>;
const MAX_UPLOAD=512*1024*1024, MAX_EXPANDED=1024*1024*1024, MAX_IMAGE=20*1024*1024;
const filename=/^[a-f0-9-]+\.(jpg|png|webp|gif)$/;
const uuid=z.string().uuid(), instant=z.string().refine(v=>!Number.isNaN(Date.parse(v)));
const folder=()=>path.resolve(process.env.BACKUP_DIR||'data/backups');
const manifestSchema=z.object({format:z.literal('personal-online-library'),version:z.literal(1),created_at:instant,
 data:z.object(Object.fromEntries(tables.map(t=>[t,z.array(z.record(z.string(),z.any())).max(100000)])) as Record<Table,z.ZodArray<z.ZodRecord<z.ZodString,z.ZodAny>>>),
 files:z.array(z.object({name:z.string().regex(filename),size:z.number().int().min(0).max(MAX_IMAGE),sha256:z.string().regex(/^[a-f0-9]{64}$/)})).max(20000)});
const date=(v:unknown)=>v===null||v===undefined?null:instant.parse(v);
function sourceUrls(value:any) {
 for(const entry of [value?.bio?.sources,value?.website?.sources])if(entry!==undefined){
  if(!Array.isArray(entry)||entry.some(u=>typeof u!=='string'||!/^https?:\/\//i.test(u)))throw new ApiError(400,'Некорректные ссылки на источники в копии');
 }
 return z.record(z.string(),z.any()).parse(value||{});
}
export function validateSnapshot(input:Snapshot):Snapshot {
 const data:Snapshot={authors:[],books:[],editions:[],book_authors:[],bibliography:[]};
 for(const a of input.authors){const {expected_revision,...v}=authorSchema.parse(a);if(a.name_key!==authorKey(v.name))throw new ApiError(400,'Некорректное имя автора в копии');
  data.authors.push({id:uuid.parse(a.id),...v,revision:z.number().int().min(1).max(2147483647).parse(a.revision??1),website:v.website||'',is_favorite:v.is_favorite??false,birth_date:v.birth_date??null,death_date:v.death_date??null,name_key:a.name_key,profile_sources:sourceUrls(a.profile_sources),deleted_at:date(a.deleted_at)});}
 for(const b of input.books){const v=bookSchema.parse({...b,authors:[],editions:[]});const {authors,editions,expected_updated_at,...values}=v;
  data.books.push({id:uuid.parse(b.id),...values,is_favorite:v.is_favorite??false,source_refs:z.array(z.any()).parse(b.source_refs||[]),created_at:instant.parse(b.created_at),updated_at:instant.parse(b.updated_at),deleted_at:date(b.deleted_at),trash_links:z.array(uuid).parse(b.trash_links||[])});}
 for(const e of input.editions)data.editions.push({...editionSchema.parse(e),id:uuid.parse(e.id),book_id:uuid.parse(e.book_id)});
 for(const b of input.bibliography)data.bibliography.push({...bibliographySchema.parse(b),id:uuid.parse(b.id),author_id:uuid.parse(b.author_id),book_id:b.book_id===null?null:uuid.parse(b.book_id)});
 for(const b of input.book_authors)data.book_authors.push({book_id:uuid.parse(b.book_id),author_id:uuid.parse(b.author_id)});
 for(const table of tables){const keys=data[table].map(x=>table==='book_authors'?`${x.book_id}/${x.author_id}`:x.id);if(new Set(keys).size!==keys.length)throw new ApiError(400,'Повторяющиеся записи в копии');}
 const authors=new Set(data.authors.map(a=>a.id)),books=new Set(data.books.map(b=>b.id));
 if(new Set(data.authors.map(a=>a.name_key)).size!==data.authors.length)throw new ApiError(400,'Повторяющиеся имена авторов в копии');
 if(data.editions.some(e=>!books.has(e.book_id))||data.book_authors.some(b=>!books.has(b.book_id)||!authors.has(b.author_id))||data.bibliography.some(b=>!authors.has(b.author_id)||(b.book_id&&!books.has(b.book_id))))throw new ApiError(400,'Нарушены связи книг и авторов в копии');
 return data;
}
export async function snapshot(client?:Pick<PoolClient,'query'>):Promise<Snapshot> {
 if(!client)return transaction(async c=>{await c.query('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ');return snapshot(c);});
 const data={} as Snapshot;
 for(const table of tables)data[table]=(await client.query(`SELECT to_jsonb(t) AS payload FROM ${table} t ORDER BY ${table==='book_authors'?'t.book_id,t.author_id':'t.id'}`)).rows.map(row=>row.payload);
 return data;
}
export const snapshotHash=(s:Snapshot)=>createHash('sha256').update(JSON.stringify(s)).digest('hex');
function counts(data:Snapshot){return {books:data.books.filter(b=>!b.deleted_at).length,authors:data.authors.filter(a=>!a.deleted_at).length,trash:data.books.filter(b=>b.deleted_at).length+data.authors.filter(a=>a.deleted_at).length,editions:data.editions.length};}
async function hashFile(file:string){const h=createHash('sha256');for await(const chunk of createReadStream(file))h.update(chunk);return h.digest('hex');}
function limit(max:number){let size=0;return new Transform({transform(chunk,encoding,callback){size+=chunk.length;callback(size>max?new ApiError(413,'Резервная копия превышает допустимый размер'):null,chunk);}});}

export async function createBackup(kind:'manual'|'before-restore'='manual',data?:Snapshot) {
 await mkdir(folder(),{recursive:true});await mkdir(uploadDir(),{recursive:true});
 const captured=data||await snapshot();const id=randomUUID(),created_at=new Date().toISOString();
 const files=[] as {name:string;size:number;sha256:string}[];let total=0;
 for(const name of (await readdir(uploadDir())).filter(n=>filename.test(n)).sort()){
  const file=path.join(uploadDir(),name),info=await lstat(file);
  if(!info.isFile()||info.isSymbolicLink())throw new ApiError(400,'Необычный файл в папке изображений');
  total+=info.size;if(info.size>MAX_IMAGE||total>MAX_EXPANDED-16*1024*1024)throw new ApiError(413,'Слишком большой объём изображений для одной копии');
  files.push({name,size:info.size,sha256:await hashFile(file)});
 }
 const manifest={format:'personal-online-library',version:1,created_at,data:captured,files};
 const pack=tar.pack(),temporary=path.join(folder(),id+'.partial'),target=path.join(folder(),id+'.tar.gz');
 const writing=pipeline(pack,createGzip(),createWriteStream(temporary,{flags:'wx',mode:0o600}));writing.catch(()=>{});
 try{
  await new Promise<void>((resolve,reject)=>pack.entry({name:'manifest.json',mode:0o600},Buffer.from(JSON.stringify(manifest)),err=>err?reject(err):resolve()));
  for(const file of files)await pipeline(createReadStream(path.join(uploadDir(),file.name)),pack.entry({name:'uploads/'+file.name,size:file.size,mode:0o600}));
  pack.finalize();await writing;
  const info=await stat(temporary);if(info.size>MAX_UPLOAD)throw new ApiError(413,'Архив превышает 512 МБ');
  await copyFile(temporary,target,constants.COPYFILE_EXCL);await rm(temporary);
  const meta={id,created_at,kind,size:info.size,images:files.length,...counts(captured)};
  await writeFile(path.join(folder(),id+'.json'),JSON.stringify(meta),{flag:'wx',mode:0o600});return meta;
 }catch(e){pack.destroy(e as Error);await writing.catch(()=>{});await rm(temporary,{force:true});await rm(target,{force:true});throw e;}
}

async function extractArchive(file:string,destination:string){
 const extract=tar.extract(),seen=new Set<string>();await mkdir(path.join(destination,'uploads'),{recursive:true});
 const actual=new Map<string,{size:number;sha256:string}>();
 extract.on('entry',(header,stream,next)=>{void(async()=>{
  if(header.type!=='file'||seen.has(header.name)||seen.size>=20001)throw new ApiError(400,'Недопустимая структура архива');
  const isManifest=header.name==='manifest.json';const name=header.name.slice(8);
  if(!isManifest&&(!header.name.startsWith('uploads/')||!filename.test(name)))throw new ApiError(400,'В архиве есть недопустимый путь');
  if((header.size||0)>(isManifest?16*1024*1024:MAX_IMAGE))throw new ApiError(413,'Слишком большой файл в архиве');
  seen.add(header.name);const h=createHash('sha256');let size=0;let prefix=Buffer.alloc(0);
  const hash=new Transform({transform(chunk,encoding,cb){size+=chunk.length;if(prefix.length<12)prefix=Buffer.concat([prefix,chunk.subarray(0,12-prefix.length)]);h.update(chunk);cb(null,chunk);}});
  await pipeline(stream,hash,createWriteStream(path.join(destination,isManifest?'manifest.json':'uploads/'+name),{flags:'wx',mode:0o600}));
  if(!isManifest){imageExtension(prefix);actual.set(name,{size,sha256:h.digest('hex')});}next();
 })().catch(e=>extract.destroy(e));});
 try{await pipeline(createReadStream(file),createGunzip(),limit(MAX_EXPANDED),extract);}catch(e){if(e instanceof ApiError)throw e;throw new ApiError(400,'Не удалось прочитать архив резервной копии');}
 let raw;try{raw=JSON.parse(await readFile(path.join(destination,'manifest.json'),'utf8'));}catch{throw new ApiError(400,'В архиве нет читаемого описания каталога');}
 const manifest=manifestSchema.parse(raw);manifest.data=validateSnapshot(manifest.data);
 if(manifest.files.length!==actual.size||new Set(manifest.files.map(f=>f.name)).size!==manifest.files.length)throw new ApiError(400,'Состав изображений не совпадает с описанием копии');
 for(const f of manifest.files){const a=actual.get(f.name);if(!a||a.size!==f.size||a.sha256!==f.sha256)throw new ApiError(400,'Повреждено изображение в резервной копии');}
 for(const value of [...manifest.data.authors.map(a=>a.photo),...manifest.data.books.map(b=>b.cover),...manifest.data.editions.map(e=>e.cover),...manifest.data.bibliography.map(b=>b.cover)])if(typeof value==='string'&&value.startsWith('/api/files/')&&!actual.has(value.slice(11)))throw new ApiError(400,'В копии отсутствует изображение, используемое каталогом');
 await writeFile(path.join(destination,'validated.json'),JSON.stringify(manifest),{flag:'wx',mode:0o600});return manifest;
}
export async function prepareRestore(request:NextRequest){
 if(!request.body)throw new ApiError(400,'Выберите архив');
 if(Number(request.headers.get('content-length')||0)>MAX_UPLOAD)throw new ApiError(413,'Максимальный размер копии — 512 МБ');
 await mkdir(folder(),{recursive:true});
 // Only temporary uploads expire; completed backup archives are retained.
 for(const name of await readdir(folder()))if(/^restore-[a-f0-9-]+$/.test(name)){
  const p=path.join(folder(),name);if(Date.now()-(await stat(p)).mtimeMs>24*60*60*1000)await rm(p,{recursive:true,force:true});
 }
 const id=randomUUID(),directory=path.join(folder(),'restore-'+id);await mkdir(directory);
 try{
  const file=path.join(directory,'incoming.tar.gz');await pipeline(Readable.fromWeb(request.body as any),limit(MAX_UPLOAD),createWriteStream(file,{flags:'wx',mode:0o600}));
  const manifest=await extractArchive(file,directory);await rm(file);
  const current=await snapshot();return {id,created_at:manifest.created_at,images:manifest.files.length,...counts(manifest.data),current:counts(current),expected_catalog_hash:snapshotHash(current)};
 }catch(e){await rm(directory,{recursive:true,force:true});throw e;}
}
export async function restoreBackup(id:string,expected:string){
 const directory=path.join(folder(),'restore-'+uuid.parse(id));let manifest:z.infer<typeof manifestSchema>;
 try{manifest=manifestSchema.parse(JSON.parse(await readFile(path.join(directory,'validated.json'),'utf8')));}catch{throw new ApiError(404,'Предпросмотр копии не найден. Загрузите архив ещё раз');}
 manifest.data=validateSnapshot(manifest.data);
 const result=await transaction(async c=>{
  await c.query('LOCK TABLE authors,books,editions,book_authors,bibliography IN ACCESS EXCLUSIVE MODE');
  const current=await snapshot(c);if(snapshotHash(current)!==expected)throw new ApiError(409,'Каталог изменился после проверки копии. Загрузите архив ещё раз, чтобы увидеть актуальное сравнение');
  const safety=await createBackup('before-restore',current);
  await mkdir(uploadDir(),{recursive:true});
  for(const f of manifest.files){
   const source=path.join(directory,'uploads',f.name),target=path.join(uploadDir(),f.name);
   if(await hashFile(source)!==f.sha256)throw new ApiError(400,'Изображение в подготовленной копии повреждено');
   const sameExisting=async()=>{try{const info=await lstat(target);if(!info.isFile()||await hashFile(target)!==f.sha256)throw new ApiError(409,'Имя изображения совпадает с другим файлом. Каталог не заменён');return true;}catch(e){if((e as NodeJS.ErrnoException).code==='ENOENT')return false;throw e;}};
   if(!await sameExisting()){try{await copyFile(source,target,constants.COPYFILE_EXCL);}catch(e){if((e as NodeJS.ErrnoException).code!=='EEXIST')throw e;await sameExisting();}}
  }
  const maxRevision=Math.max(1,...current.authors.map(a=>Number(a.revision)||1),...manifest.data.authors.map(a=>Number(a.revision)||1));
  await c.query("SELECT setval('author_revision_clock',GREATEST((SELECT last_value FROM author_revision_clock),$1),true)",[maxRevision]);
  const fresh=(await c.query("SELECT id,nextval('author_revision_clock')::integer AS revision FROM jsonb_to_recordset($1::jsonb) AS restored(id uuid)",[JSON.stringify(manifest.data.authors.map(a=>({id:a.id})))])).rows;
  const revisions=new Map(fresh.map(a=>[a.id,a.revision]));
  manifest.data.authors=manifest.data.authors.map(a=>({...a,revision:revisions.get(a.id)}));
  const bookTime=new Date(Math.max(Date.now(),...current.books.map(b=>Date.parse(String(b.updated_at))),...manifest.data.books.map(b=>Date.parse(String(b.updated_at))))+1).toISOString();
  manifest.data.books=manifest.data.books.map(b=>({...b,updated_at:bookTime}));
  for(const t of ['bibliography','editions','book_authors','books','authors'])await c.query(`DELETE FROM ${t}`);
  for(const t of tables)if(manifest.data[t].length)await c.query(`INSERT INTO ${t} SELECT * FROM jsonb_populate_recordset(NULL::${t},$1::jsonb)`,[JSON.stringify(manifest.data[t])]);
  return {ok:true,safety_backup_id:safety.id,...counts(manifest.data)};
 });
 await rm(directory,{recursive:true,force:true});return result;
}
export async function backupRoutes(request:NextRequest,id?:string,action?:string):Promise<NextResponse> {
 const method=request.method;
 if(method==='GET'&&!id){await mkdir(folder(),{recursive:true});const rows=[];for(const name of await readdir(folder()))if(/^[a-f0-9-]+\.json$/.test(name)){try{rows.push(JSON.parse(await readFile(path.join(folder(),name),'utf8')));}catch{}}return NextResponse.json(rows.sort((a,b)=>b.created_at.localeCompare(a.created_at)));}
 if(method==='POST'&&!id)return NextResponse.json(await createBackup());
 if(method==='POST'&&id==='preview')return NextResponse.json(await prepareRestore(request));
 if(method==='POST'&&action==='restore'&&id){const body=z.object({confirm:z.literal(true),expected_catalog_hash:z.string().regex(/^[a-f0-9]{64}$/)}).parse(await request.json());return NextResponse.json(await restoreBackup(id,body.expected_catalog_hash));}
 if(method==='GET'&&action==='download'&&id){uuid.parse(id);const file=path.join(folder(),id+'.tar.gz');let info;try{info=await stat(file);}catch{throw new ApiError(404,'Копия не найдена');}
  return new NextResponse(Readable.toWeb(createReadStream(file)) as ReadableStream,{headers:{'Content-Type':'application/gzip','Content-Length':String(info.size),'Content-Disposition':`attachment; filename="library-${id}.tar.gz"`,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});}
 throw new ApiError(404,'Копия не найдена');
}
