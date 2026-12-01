import { mkdir, writeFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { ApiError } from './validation';
export const uploadDir = () => path.resolve(process.env.UPLOAD_DIR || 'data/uploads');
const MAX = 5 * 1024 * 1024;
export function imageExtension(data: Buffer) {
  if (data.subarray(0,3).equals(Buffer.from([255,216,255]))) return 'jpg';
  if (data.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))) return 'png';
  if (data.subarray(0,4).toString() === 'RIFF' && data.subarray(8,12).toString() === 'WEBP') return 'webp';
  if (['GIF87a','GIF89a'].includes(data.subarray(0,6).toString())) return 'gif';
  throw new ApiError(400, 'Поддерживаются изображения JPG, PNG, WEBP и GIF');
}
export async function saveImage(data: Buffer) {
  if (data.length > MAX) throw new ApiError(413, 'Максимальный размер изображения — 5 МБ');
  const ext = imageExtension(data); const filename = `${randomUUID()}.${ext}`;
  await mkdir(uploadDir(), { recursive: true });
  await writeFile(path.join(uploadDir(), filename), data, { flag: 'wx' });
  return `/api/files/${filename}`;
}
export async function localImage(url: string): Promise<string> {
  if (!url || url.startsWith('/api/files/')) return url;
  const parsed = new URL(url);
  if (parsed.protocol !== 'https:' || parsed.hostname !== 'covers.openlibrary.org' || parsed.username || parsed.password || parsed.port) throw new ApiError(400, 'Для своей обложки загрузите файл. Автозагрузка поддерживает обложки Open Library');
  const response = await fetch(url, { signal: AbortSignal.timeout(15000), redirect: 'error' });
  if (!response.ok || Number(response.headers.get('content-length') || 0) > MAX) throw new ApiError(502, 'Не удалось загрузить обложку. Уберите её или загрузите файл вручную');
  const reader = response.body?.getReader(); if (!reader) throw new ApiError(502, 'Пустое изображение');
  const chunks: Uint8Array[] = []; let length = 0;
  while (true) { const {done,value}=await reader.read(); if(done) break; length+=value.length; if(length>MAX){await reader.cancel();throw new ApiError(413,'Изображение слишком большое');} chunks.push(value); }
  return saveImage(Buffer.concat(chunks));
}
