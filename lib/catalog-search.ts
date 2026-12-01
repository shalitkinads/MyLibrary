import type {Book} from './types';
import {normalizeIsbn} from './isbn';
const normalized=(text:string)=>text.normalize('NFKC').toLocaleLowerCase('ru').replace(/ё/g,'е').replace(/[^\p{L}\p{N}]+/gu,' ').trim();
export function matchesBookSearch(book:Pick<Book,'title'|'authors'|'editions'|'series'>,query:string){
 const isbn=normalizeIsbn(query);
 if(isbn)return book.editions.some(e=>normalizeIsbn(e.isbn)===isbn);
 const words=normalized(query).split(/\s+/).filter(Boolean);
 const text=normalized([book.title,...book.authors.map(a=>a.name),...book.editions.map(e=>e.isbn),book.series].join(' '));
 return words.every(word=>text.includes(word));
}
