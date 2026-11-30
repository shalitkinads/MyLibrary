/** Accept ISBN-10/13 with common prefixes, spaces and printed dash variants. */
export function normalizeIsbn(value:string):string|null {
 const cleaned=value.trim().replace(/^ISBN(?:-1[03])?\s*:?\s*/i,'').replace(/[\s\-\u2010-\u2015\u2212]/g,'').toUpperCase();
 return /^(\d{9}[\dX]|\d{13})$/.test(cleaned) ? cleaned : null;
}
