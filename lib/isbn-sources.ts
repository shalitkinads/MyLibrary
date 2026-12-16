import { normalizeIsbn } from './isbn';

/** Local format/checksum validation does not establish that an edition exists. */
export function checkIsbn(value: string): { isbn: string | null; error: string | null } {
  const isbn = normalizeIsbn(value);
  if (!isbn) return { isbn: null, error: 'ISBN должен содержать 10 или 13 символов. Буква X допустима только в конце ISBN-10.' };
  if (isbn.length === 13 && !/^(978|979)/.test(isbn)) {
    return { isbn, error: 'ISBN-13 должен начинаться с 978 или 979. Проверьте номер издания.' };
  }
  const sum = [...isbn].reduce((total, character, index) => {
    const digit = character === 'X' ? 10 : Number(character);
    return total + digit * (isbn.length === 10 ? 10 - index : index % 2 ? 3 : 1);
  }, 0);
  return { isbn, error: sum % (isbn.length === 10 ? 11 : 10) === 0 ? null : 'Контрольная сумма ISBN не совпадает. Проверьте цифры и последнюю цифру или X.' };
}

export interface IsbnSource { id: string; name: string; url: string }
export interface IsbnEditionMatch {
  id: string | number;
  title: string;
  authors: string[];
  publisher: string;
  year: string;
  isbn: string;
  link: string;
}

export function validateIsbn(value: string): string | null {
  const { isbn, error } = checkIsbn(value);
  return error ? null : isbn;
}

/** Search destinations only; no requests or claims about search results. */
export function isbnSources(value: string): IsbnSource[] {
  const { isbn, error } = checkIsbn(value);
  if (!isbn || error) return [];
  const query = encodeURIComponent(isbn);
  return [
    { id: 'rsl', name: 'РГБ', url: 'https://search.rsl.ru/ru/search' },
    { id: 'litres', name: 'Литрес', url: `https://www.litres.ru/search/?q=${query}` },
    { id: 'chitai-gorod', name: 'Читай-город', url: `https://www.chitai-gorod.ru/search?phrase=${query}` },
    { id: 'labirint', name: 'Лабиринт', url: `https://www.labirint.ru/search/${query}/` },
    { id: 'ozon', name: 'Ozon', url: `https://www.ozon.ru/search/?text=${query}` },
    { id: 'livelib', name: 'LiveLib', url: `https://www.livelib.ru/find/books/${query}` },
    { id: 'fantlab', name: 'Фантлаб', url: `https://fantlab.ru/searchmain?searchstr=${query}` },
  ];
}
