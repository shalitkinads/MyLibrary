import sharp from 'sharp';
import path from 'node:path';
import {mkdir,stat,readFile,writeFile} from 'node:fs/promises';
import {NextRequest,NextResponse} from 'next/server';
import {ApiError} from './validation';
import {uploadDir} from './media';
const pending=new Map<string,Promise<Buffer>>();
export async function imageResponse(request:NextRequest,name:string,thumbnail=false){
 if(!/^[a-f0-9-]+\.(jpg|png|webp|gif)$/.test(name))throw new ApiError(404,'Изображение не найдено');
 const original=path.join(uploadDir(),name);let info;
 try{info=await stat(original);}catch{throw new ApiError(404,'Изображение не найдено');}
 const width=Number(request.nextUrl.searchParams.get('w')||384);
 if(thumbnail&&![128,256,384,640,960].includes(width))throw new ApiError(400,'Неподдерживаемый размер превью');
 const version=`${name}-${info.size}-${Math.trunc(info.mtimeMs)}-${thumbnail?width:'original'}-v1`;
 const etag='"'+version+'"';const headers={'Cache-Control':'private, no-cache','ETag':etag,'X-Content-Type-Options':'nosniff'};
 if(request.headers.get('if-none-match')?.split(',').map(s=>s.trim().replace(/^W\//,'')).includes(etag))return new NextResponse(null,{status:304,headers});
 if(!thumbnail){const types:Record<string,string>={jpg:'image/jpeg',png:'image/png',webp:'image/webp',gif:'image/gif'};return new NextResponse(await readFile(original),{headers:{...headers,'Content-Type':types[name.split('.').pop()!]}});}
 const cache=process.env.THUMBNAIL_DIR||path.join(uploadDir(),'thumbnails');const target=path.join(cache,version+'.webp');
 const render=async()=>{
  try{return await readFile(target);}catch(e){if((e as NodeJS.ErrnoException).code!=='ENOENT')throw e;}
  await mkdir(cache,{recursive:true});
  let bytes:Buffer;try{bytes=await sharp(original,{limitInputPixels:64000000}).rotate().resize({width,withoutEnlargement:true}).webp({quality:80}).toBuffer();}catch{throw new ApiError(422,'Не удалось подготовить превью. Можно открыть исходное изображение.');}
  try{await writeFile(target,bytes,{flag:'wx',mode:0o600});}catch(e){if((e as NodeJS.ErrnoException).code!=='EEXIST')throw e;}
  return bytes;
 };
 let job=pending.get(target);if(!job){job=render();pending.set(target,job);}
 let bytes:Buffer;try{bytes=await job;}finally{if(pending.get(target)===job)pending.delete(target);}
 return new NextResponse(new Uint8Array(bytes),{headers:{...headers,'Content-Type':'image/webp','Content-Length':String(bytes.length)}});
}
