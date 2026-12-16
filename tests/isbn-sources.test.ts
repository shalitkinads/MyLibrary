import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeIsbn } from '../lib/isbn';
import { checkIsbn, isbnSources, validateIsbn } from '../lib/isbn-sources';

test('ISBN-10 accepts a digit or X check character and normalizes printed formatting', () => {
  assert.equal(validateIsbn('ISBN-10: 0-306-40615-2'), '0306406152');
  assert.equal(validateIsbn('ISBN 0–8044–2957–x'), '080442957X');
  assert.equal(checkIsbn('080442957X').error, null);
});

test('ISBN-13 checks its checksum and accepts both 978 and 979 prefixes', () => {
  assert.equal(validateIsbn('ISBN-13: 978–0–306–40615–7'), '9780306406157');
  assert.equal(validateIsbn('9791234567896'), '9791234567896');
  assert.equal(validateIsbn('9780306406158'), null);
  assert.equal(validateIsbn('9791234567897'), null);
});

test('A valid EAN checksum does not turn a non-ISBN prefix into an ISBN', () => {
  assert.equal(validateIsbn('4006381333931'), null);
  assert.match(checkIsbn('4006381333931').error!, /978.*979/);
});

test('Invalid checksum stays distinct from malformed input without changing legacy ISBN recognition', () => {
  assert.equal(normalizeIsbn('9780306406158'), '9780306406158');
  assert.equal(checkIsbn('9780306406158').isbn, '9780306406158');
  assert.match(checkIsbn('9780306406158').error!, /Контрольная сумма/);
  for (const value of ['', '1984', 'Название книги', 'X804429570', '978030640615X', '0306406153']) {
    assert.equal(validateIsbn(value), null);
    assert.ok(checkIsbn(value).error);
    assert.deepEqual(isbnSources(value), []);
  }
});

test('Seven catalogue searches use fixed HTTPS hosts and normalized ISBN only', () => {
  const sources = isbnSources('ISBN 978–0–306–40615–7');
  assert.deepEqual(sources.map(source => source.name), ['РГБ', 'Литрес', 'Читай-город', 'Лабиринт', 'Ozon', 'LiveLib', 'Фантлаб']);
  assert.equal(new Set(sources.map(source => source.id)).size, 7);
  assert.deepEqual(sources.map(source => new URL(source.url).hostname), ['search.rsl.ru', 'www.litres.ru', 'www.chitai-gorod.ru', 'www.labirint.ru', 'www.ozon.ru', 'www.livelib.ru', 'fantlab.ru']);
  for (const source of sources) {
    const url = new URL(source.url);
    assert.equal(url.protocol, 'https:');
    assert.equal(url.username, '');
    assert.equal(url.password, '');
    assert.equal(url.hash, '');
  }
  assert.equal(sources[0].url, 'https://search.rsl.ru/ru/search');
  assert.equal(new URL(sources[1].url).searchParams.get('q'), '9780306406157');
  assert.equal(new URL(sources[2].url).searchParams.get('phrase'), '9780306406157');
  assert.equal(new URL(sources[3].url).pathname, '/search/9780306406157/');
  assert.equal(new URL(sources[4].url).searchParams.get('text'), '9780306406157');
  assert.equal(new URL(sources[5].url).pathname, '/find/books/9780306406157');
  assert.equal(new URL(sources[6].url).searchParams.get('searchstr'), '9780306406157');
});

test('ISBN-10 X remains in the search query while URL metacharacters and arbitrary text are rejected', () => {
  const source = isbnSources('ISBN: 0-8044-2957-x').find(item => item.id === 'litres')!;
  assert.equal(new URL(source.url).searchParams.get('q'), '080442957X');
  for (const value of ['9780306406157&redirect=https://example.com', 'javascript:9780306406157', '9780306406157#fragment']) {
    assert.deepEqual(isbnSources(value), []);
  }
});
