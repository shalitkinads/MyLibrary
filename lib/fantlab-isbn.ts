import { validateIsbn, type IsbnEditionMatch } from './isbn-sources';
import { ApiError } from './validation';

const api = 'https://api.fantlab.ru';
const unavailable = () => new ApiError(502, 'Фантлаб временно недоступен. Попробуйте позже или откройте поиск на сайте.');

function isbnKey(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const isbn = validateIsbn(value);
  if (!isbn || isbn.length === 13) return isbn;
  const body = '978' + isbn.slice(0, 9);
  const sum = [...body].reduce((total, digit, index) => total + Number(digit) * (index % 2 ? 3 : 1), 0);
  return body + (10 - sum % 10) % 10;
}

function plain(value: unknown, limit = 1000): string {
  return typeof value === 'string' ? value.replace(/\[\/?[a-z][^\]]*\]/gi, '').replace(/<[^>]*>/g, '')
    .replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .trim().slice(0, limit) : '';
}

/** Public read contract: FantLab/FantLab-API Docs/search.md and Docs/edition.md. */
export async function checkFantlabIsbn(value: string): Promise<{ editions: IsbnEditionMatch[]; warnings: string[] }> {
  const isbn = validateIsbn(value);
  if (!isbn) throw new ApiError(400, 'Проверьте ISBN: нужны 10 или 13 символов и верная контрольная цифра.');
  const signal = AbortSignal.timeout(12000);
  async function get(path: string): Promise<any> {
    try {
      const response = await fetch(api + path, { signal, redirect: 'error', cache: 'no-store', headers: { Accept: 'application/json' } });
      if (!response.ok) throw unavailable();
      const data = await response.json();
      if (!data || (typeof data === 'object' && data.error)) throw unavailable();
      return data;
    } catch { throw unavailable(); }
  }

  const search = await get(`/search-editions?q=${encodeURIComponent(isbn)}&onlymatches=1`);
  const matches: unknown[] = Array.isArray(search) ? search : search.matches;
  if (!Array.isArray(matches)) throw unavailable();
  const ids = [...new Set(matches.flatMap((row: any) => {
    const id = Number(row?.edition_id);
    return Number.isSafeInteger(id) && id > 0 ? [id] : [];
  }))].slice(0, 3);
  if (matches.length && !ids.length) throw unavailable();

  const editions: IsbnEditionMatch[] = [];
  const warnings: string[] = [];
  let failures = 0;
  for (const id of ids) {
    try {
      const detail = await get(`/edition/${id}`);
      if (Number(detail.edition_id) !== id || !Array.isArray(detail.isbns) || !plain(detail.edition_name)) throw unavailable();
      if (!detail.isbns.some((candidate: unknown) => isbnKey(candidate) === isbnKey(isbn))) continue;
      const names = (items: unknown, limit: number, kind?: string) => Array.isArray(items) ? [...new Set(items
        .filter(item => item && typeof item === 'object' && (!kind || !item.type || item.type === kind))
        .map(item => plain(item.name, limit)).filter(Boolean))] : [];
      editions.push({
        id: String(id), title: plain(detail.edition_name), authors: names(detail.creators?.authors, 500, 'autor').slice(0, 30),
        publisher: names(detail.creators?.publishers, 500).join(', ').slice(0, 1000),
        year: /^\d{4}$/.test(String(detail.year)) ? String(detail.year) : '',
        isbn, link: `https://fantlab.ru/edition${id}`,
      });
    } catch { failures++; }
  }
  if (failures && !editions.length) throw unavailable();
  if (failures) warnings.push('Часть записей Фантлаба не удалось загрузить. Показаны доступные совпадения.');
  if (matches.length > 3) warnings.push('Проверены первые три издания из выдачи Фантлаба. Полный список можно посмотреть на сайте.');
  return { editions, warnings };
}
