import { ApiError } from './validation';
import { normalizeIsbn } from './isbn';
const base = 'https://openlibrary.org';
let lastRequest = 0;
let queue: Promise<unknown> = Promise.resolve();
export function external(path: string): Promise<any> {
  const result = queue.catch(() => {}).then(async () => {
    const gap = 1050 - (Date.now() - lastRequest);
    if (gap > 0) await new Promise(resolve => setTimeout(resolve, gap));
    lastRequest = Date.now();
    try {
      const response = await fetch(base + path, { signal: AbortSignal.timeout(12000), headers: { 'User-Agent': 'PersonalLibrary/1.0 (local personal catalog)' }, cache: 'no-store' });
      if (response.status === 404) throw new ApiError(404, 'Запись не найдена в Open Library');
      if (!response.ok) throw new Error('Unavailable');
      return await response.json();
    } catch (error) {
      if (error instanceof ApiError) throw error;
      throw new ApiError(502, 'Open Library временно недоступна. Можно заполнить сведения вручную');
    }
  });
  queue = result; return result;
}
export function textValue(v: any): string { return typeof v === 'string' ? v : v?.value || ''; }
const cover = (record:any) => record?.covers?.find((id:any) => Number.isInteger(id) && id > 0);
const coverUrl = (record:any) => cover(record) ? `https://covers.openlibrary.org/b/id/${cover(record)}-L.jpg` : '';
export async function lookup(query: string) {
  const q = query.trim(); if (q.length < 2 || q.length > 300) throw new ApiError(400, 'Введите название или ISBN');
  const isbn = normalizeIsbn(q);
  if (isbn) {
    let edition;
    try { edition = await external(`/isbn/${isbn}.json`); }
    catch (error) { if (error instanceof ApiError && error.status === 404) return []; throw error; }
    return [{ title: edition.title, original_year: '', authors: [], cover: coverUrl(edition), key: edition.works?.[0]?.key || '', editionKey: edition.key, isbn }];
  }
  const data = await external(`/search.json?q=${encodeURIComponent(q)}&limit=12&fields=key,title,author_name,first_publish_year,cover_i`);
  return (data.docs || []).map((d: any) => ({ title: d.title, authors: d.author_name || [], original_year: String(d.first_publish_year || ''), cover: d.cover_i > 0 ? `https://covers.openlibrary.org/b/id/${d.cover_i}-L.jpg` : '', key: d.key }));
}
export async function metadata(workKey: string, editionKey?: string) {
  if ((workKey && !/^\/works\/OL\d+W$/.test(workKey)) || (editionKey && !/^\/books\/OL\d+M$/.test(editionKey)) || (!workKey && !editionKey)) throw new ApiError(400, 'Некорректный идентификатор книги');
  const warnings:string[]=[];
  async function optional(path:string, label:string) {
    try { return await external(path); }
    catch { warnings.push(`Не удалось получить ${label} из Open Library. Остальные доступные сведения загружены.`); return null; }
  }
  // Fetch the exact edition first: its Russian title and publication year must not
  // be replaced by the original work's title or year.
  const edition=editionKey ? await optional(`${editionKey}.json`, 'сведения об издании') : null;
  const work=workKey ? await optional(`${workKey}.json`, 'сведения о произведении') : null;
  if (!edition && !work) throw new ApiError(502, 'Не удалось загрузить сведения из Open Library. Попробуйте ещё раз или заполните книгу вручную');
  const authorKeys = [...new Set<string>((work?.authors?.length ? work.authors : edition?.authors || []).map((a:any) => a.author?.key || a.key).filter((k:any) => typeof k === 'string' && /^\/authors\/OL\d+A$/.test(k)))].slice(0,8);
  const authors:string[] = [];
  for (const key of authorKeys) { const a=await optional(`${key}.json`, 'имя автора'); if(a?.name)authors.push(a.name); }
  return { title: edition?.title || work?.title || '', authors, synopsis: textValue(edition?.description || work?.description),
    original_year: String(work?.first_publish_date || '').match(/\b\d{4}\b/)?.[0] || '', genres: [], cover: coverUrl(edition) || coverUrl(work), warnings,
    edition: edition ? {publisher: (edition.publishers || []).join(', '),year: String(edition.publish_date || ''),isbn: edition.isbn_13?.[0] || edition.isbn_10?.[0] || '',translator: (edition.contributions || []).filter((c:any) => /translat/i.test(c.role)).map((c:any) => c.name).join(', '),cover: coverUrl(edition),link:`${base}${edition.key}`,external_key:edition.key} : null };
}
