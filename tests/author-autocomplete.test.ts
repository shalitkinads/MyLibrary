import { test } from 'node:test';
import assert from 'node:assert/strict';
import { authorSegment, insertAuthor, suggestAuthors } from '../lib/author-autocomplete';

const authors = [
  { id: 'tolstoy', name: 'Лев Толстой' },
  { id: 'dostoevsky', name: 'Фёдор Достоевский' },
  { id: 'belyaev', name: 'Александр Беляев' },
  { id: 'pushkin', name: 'Александр Пушкин' },
];

test('Author suggestions match inside words, ignoring case and ё/е', () => {
  for (const query of ['СТОЕВ', 'федор', 'ФЁДОР', 'Достоевский Фед']) {
    assert.deepEqual(suggestAuthors(authors, query, query.length).map(a => a.id), ['dostoevsky']);
  }
  assert.deepEqual(suggestAuthors(authors, 'кин алекс', 9).map(a => a.id), ['pushkin']);
});

test('Empty and unmatched input keep manual entry available without listing the catalogue', () => {
  for (const value of ['', ' ', '; ', '---', 'Совершенно новый автор']) {
    assert.deepEqual(suggestAuthors(authors, value, value.length), []);
  }
});

test('Author query follows the caret in first, middle and last segments', () => {
  const value = ' Лев ; Дост ; Пуш ';
  assert.deepEqual(authorSegment(value, 3), { start: 0, end: 5, query: 'Лев' });
  assert.deepEqual(authorSegment(value, 9), { start: 6, end: 12, query: 'Дост' });
  assert.deepEqual(authorSegment(value, value.length), { start: 13, end: value.length, query: 'Пуш' });
  assert.deepEqual(suggestAuthors(authors, value, 9).map(a => a.id), ['dostoevsky']);
  assert.deepEqual(suggestAuthors(authors, value, value.length).map(a => a.id), ['pushkin']);
});

test('Semicolon boundaries and out-of-range carets select a predictable segment', () => {
  assert.deepEqual(authorSegment('; Лев;', 0), { start: 0, end: 0, query: '' });
  assert.deepEqual(authorSegment('; Лев;', 1), { start: 1, end: 5, query: 'Лев' });
  assert.deepEqual(authorSegment('; Лев;', 5), { start: 1, end: 5, query: 'Лев' });
  assert.deepEqual(authorSegment('; Лев;', 6), { start: 6, end: 6, query: '' });
  assert.equal(authorSegment('Лев; Пуш', -10).query, 'Лев');
  assert.equal(authorSegment('Лев; Пуш', 100).query, 'Пуш');
});

test('Previously entered authors are excluded using the same unordered author key as storage', () => {
  const before = 'Достоевский ФЕДОР; стоев';
  const after = 'стоев; Достоевский ФЕДОР';
  assert.deepEqual(suggestAuthors(authors, before, before.length), []);
  assert.deepEqual(suggestAuthors(authors, after, 3), []);
  // The active text can still be replaced with the canonical library name.
  assert.deepEqual(suggestAuthors(authors, 'достоевский федор', 4).map(a => a.name), ['Фёдор Достоевский']);
});

test('Suggestions deduplicate author aliases, are sorted and limited to eight without mutating input', () => {
  const many = Array.from({ length: 12 }, (_, i) => ({ id: String(i), name: `Автор ${String(12 - i).padStart(2, '0')}` }));
  const snapshot = JSON.stringify(many);
  const result = suggestAuthors(many, 'авт', 3);
  assert.equal(result.length, 8);
  assert.deepEqual(result.map(a => a.name), ['Автор 01', 'Автор 02', 'Автор 03', 'Автор 04', 'Автор 05', 'Автор 06', 'Автор 07', 'Автор 08']);
  assert.equal(JSON.stringify(many), snapshot);
  assert.equal(suggestAuthors([...authors, { id: 'alias', name: 'Достоевский Федор' }], 'дост', 4).length, 1);
});

test('Choosing an author replaces the entire active segment and preserves both neighbours exactly', () => {
  const value = '  Лев Толстой ;  дост  ; Александр Пушкин ';
  const result = insertAuthor(value, value.indexOf('дост') + 2, 'Фёдор Достоевский');
  assert.equal(result.value, '  Лев Толстой ;  Фёдор Достоевский  ; Александр Пушкин ');
  assert.equal(result.caret, result.value.indexOf('  ; Александр'));
  assert.deepEqual(suggestAuthors(authors, result.value + '; дост', result.value.length + 6), []);
});

test('Choosing in first or final empty segment preserves delimiters and puts caret after canonical name', () => {
  assert.deepEqual(insertAuthor('тол; Автор вручную', 2, 'Лев Толстой'), { value: 'Лев Толстой; Автор вручную', caret: 11 });
  const value = 'Лев Толстой;   ';
  const result = insertAuthor(value, value.length, 'Фёдор Достоевский');
  assert.equal(result.value, 'Лев Толстой;   Фёдор Достоевский');
  assert.equal(result.caret, result.value.length);
});
