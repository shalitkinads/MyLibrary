import test from 'node:test';
import assert from 'node:assert/strict';
import { checkFantlabIsbn } from '../lib/fantlab-isbn';

const isbn = '9780306406157';
const edition = (id = 1, code = isbn) => ({ edition_id: id, edition_name: '[b]Тестовое издание[/b]',
  isbns: [code], year: 2001, creators: { authors: [{ name: 'Автор', type: 'autor' }, { name: 'Художник', type: 'art' }],
    publishers: [{ name: 'Издательство', type: 'publisher' }] } });
function mockFetch(t: any, handler: (url: string) => Response | Promise<Response>) {
  const calls: string[] = [];
  t.mock.method(globalThis, 'fetch', async (input: any, init: any) => {
    const url = String(input); calls.push(url);
    assert.ok(url.startsWith('https://api.fantlab.ru/'));
    assert.equal(init.redirect, 'error'); assert.ok(init.signal);
    return handler(url);
  });
  return calls;
}
const json = (data: unknown, status = 200) => Response.json(data, { status });

test('FantLab validates ISBN before making requests', async t => {
  const calls = mockFetch(t, () => { throw new Error('unexpected network'); });
  await assert.rejects(() => checkFantlabIsbn('9780306406158'), (error: any) => error.status === 400);
  assert.equal(calls.length, 0);
});

test('FantLab checks exact edition ISBN and maps structured bibliographic facts', async t => {
  mockFetch(t, url => json(url.includes('search-editions') ? [{ edition_id: 1 }] : edition()));
  assert.deepEqual(await checkFantlabIsbn('ISBN 978-0-306-40615-7'), { editions: [{ id: '1',
    title: 'Тестовое издание', authors: ['Автор'], publisher: 'Издательство', year: '2001', isbn,
    link: 'https://fantlab.ru/edition1' }], warnings: [] });
});

test('Equivalent ISBN-10/13 match but a different reissue is excluded', async t => {
  mockFetch(t, url => json(url.includes('search-editions') ? [{ edition_id: 1 }, { edition_id: 2 }]
    : url.endsWith('/1') ? edition(1, '0-306-40615-2') : edition(2, '9780140449136')));
  const result = await checkFantlabIsbn(isbn);
  assert.equal(result.editions.length, 1); assert.equal(result.editions[0].id, '1');
});

test('Empty results differ from failed or malformed provider responses', async t => {
  const scenarios = ['empty', 'http', 'schema', 'network']; let scenario = '';
  mockFetch(t, () => {
    if (scenario === 'empty') return json([]);
    if (scenario === 'http') return json({ message: 'down' }, 503);
    if (scenario === 'schema') return json({ unexpected: true });
    throw new Error('connection failed');
  });
  for (scenario of scenarios) {
    if (scenario === 'empty') assert.deepEqual(await checkFantlabIsbn(isbn), { editions: [], warnings: [] });
    else await assert.rejects(() => checkFantlabIsbn(isbn), (error: any) => error.status === 502);
  }
});

test('Invalid detail IDs and missing detail ISBN are not accepted as a verified edition', async t => {
  let detail: any = { ...edition(), edition_id: 2 };
  mockFetch(t, url => json(url.includes('search-editions') ? [{ edition_id: 1 }] : detail));
  await assert.rejects(() => checkFantlabIsbn(isbn), (error: any) => error.status === 502);
  detail = { ...edition(), isbns: undefined };
  await assert.rejects(() => checkFantlabIsbn(isbn), (error: any) => error.status === 502);
});

test('Candidate requests are deduplicated and bounded; partial failure remains visible', async t => {
  const calls = mockFetch(t, url => {
    if (url.includes('search-editions')) return json([{ edition_id: 1 }, { edition_id: 1 }, { edition_id: 2 }, { edition_id: 3 }, { edition_id: 4 }]);
    if (url.endsWith('/2')) return json({}, 503);
    return json(edition(Number(url.split('/').at(-1))));
  });
  const result = await checkFantlabIsbn(isbn);
  assert.deepEqual(result.editions.map(e => e.id), ['1', '3']);
  assert.equal(calls.length, 4); assert.equal(result.warnings.length, 2);
});
