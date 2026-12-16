import { authorKey, normalize } from './validation';

export type AuthorOption = { id: string; name: string };

/** The semicolon-delimited author at the caret; offsets exclude the separators. */
export function authorSegment(value: string, caret: number) {
  const position = Math.max(0, Math.min(value.length, Math.trunc(caret)));
  const start = position === 0 ? 0 : value.lastIndexOf(';', position - 1) + 1;
  const separator = value.indexOf(';', position);
  const end = separator === -1 ? value.length : separator;
  return { start, end, query: value.slice(start, end).trim() };
}

export function suggestAuthors(authors: readonly AuthorOption[], value: string, caret: number): AuthorOption[] {
  const segment = authorSegment(value, caret);
  const words = normalize(segment.query).split(' ').filter(Boolean);
  if (!words.length) return [];

  const selected = new Set(
    (value.slice(0, segment.start) + ';' + value.slice(segment.end))
      .split(';').map(authorKey).filter(Boolean)
  );
  const seen = new Set<string>();
  return [...authors].sort((a, b) => a.name.localeCompare(b.name, 'ru')).filter(author => {
    const key = authorKey(author.name);
    if (!key || selected.has(key) || seen.has(key)) return false;
    const name = normalize(author.name);
    if (!words.every(word => name.includes(word))) return false;
    seen.add(key);
    return true;
  }).slice(0, 8);
}

/** Replace only the active author, preserving neighbouring authors and whitespace. */
export function insertAuthor(value: string, caret: number, name: string) {
  const { start, end } = authorSegment(value, caret);
  const raw = value.slice(start, end);
  const leading = raw.match(/^\s*/)?.[0] || '';
  const trailing = raw.trim() ? raw.match(/\s*$/)?.[0] || '' : '';
  return {
    value: value.slice(0, start) + leading + name + trailing + value.slice(end),
    caret: start + leading.length + name.length,
  };
}
