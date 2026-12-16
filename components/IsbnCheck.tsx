'use client';

import { useEffect, useRef, useState } from 'react';
import { checkIsbn, isbnSources, type IsbnEditionMatch } from '@/lib/isbn-sources';
import { api } from './shared';

type SearchState = { isbn: string; loading: boolean; editions: IsbnEditionMatch[]; warnings: string[]; error: string | null };

export default function IsbnCheck({ value, onApply }: { value: string; onApply?: (edition: IsbnEditionMatch) => void }) {
  const [copying, setCopying] = useState(false);
  const [notice, setNotice] = useState<{ isbn: string; text: string; error: boolean } | null>(null);
  const [search, setSearch] = useState<SearchState | null>(null);
  const requestId = useRef(0);
  const controller = useRef<AbortController | null>(null);
  const { isbn, error } = checkIsbn(value);
  const validIsbn = error ? null : isbn;
  const currentIsbn = useRef(validIsbn);
  currentIsbn.current = validIsbn;
  useEffect(() => () => { requestId.current++; controller.current?.abort(); }, [validIsbn]);

  if (!value.trim()) return null;
  const sources = isbnSources(value);
  const result = search?.isbn === validIsbn ? search : null;

  async function copyIsbn() {
    if (!isbn) return;
    setCopying(true);
    setNotice(null);
    try {
      if (!window.isSecureContext || !navigator.clipboard?.writeText) {
        throw new Error('Автокопирование недоступно в этом браузере или подключении. Выделите ISBN выше и скопируйте вручную.');
      }
      await navigator.clipboard.writeText(isbn);
      setNotice({ isbn, text: 'ISBN скопирован.', error: false });
    } catch (reason) {
      setNotice({ isbn, text: reason instanceof Error && reason.message.startsWith('Автокопирование') ? reason.message : 'Не удалось скопировать ISBN. Выделите номер выше и скопируйте вручную.', error: true });
    } finally { setCopying(false); }
  }

  async function findFantlab() {
    if (!validIsbn) return;
    const serial = ++requestId.current;
    controller.current?.abort();
    const abort = new AbortController();
    controller.current = abort;
    const timeout = setTimeout(() => abort.abort(), 15000);
    setSearch({ isbn: validIsbn, loading: true, editions: [], warnings: [], error: null });
    try {
      const data = await api<{ editions: IsbnEditionMatch[]; warnings?: string[] }>(`isbn-check?isbn=${encodeURIComponent(validIsbn)}`, { signal: abort.signal });
      if (serial !== requestId.current || currentIsbn.current !== validIsbn) return;
      setSearch({ isbn: validIsbn, loading: false, editions: data.editions.slice(0, 5), warnings: data.warnings || [], error: null });
    } catch (reason) {
      if (serial !== requestId.current || currentIsbn.current !== validIsbn) return;
      setSearch({ isbn: validIsbn, loading: false, editions: [], warnings: [], error: abort.signal.aborted ? 'Фантлаб не ответил вовремя. Повторите поиск или откройте каталог по ссылке.' : reason instanceof Error ? reason.message : 'Не удалось проверить ISBN в Фантлабе. Повторите поиск или откройте каталог по ссылке.' });
    } finally { clearTimeout(timeout); }
  }

  return <div className="isbn-check">
    <p className={`small ${error ? 'isbn-check-warning' : 'muted'}`}>{error || 'Контрольная сумма ISBN верна. Сведения сверяйте по конкретному изданию.'}</p>
    {!error && isbn && <details>
      <summary>Сверить ISBN в каталогах</summary>
      <div className="isbn-check-copy"><code>{isbn}</code><button type="button" className="button secondary" disabled={copying} onClick={copyIsbn}>{copying ? 'Копирование…' : 'Скопировать ISBN'}</button></div>
      {notice?.isbn === isbn && <p className={`small ${notice.error ? 'isbn-check-warning' : 'muted'}`} role={notice.error ? 'alert' : 'status'}>{notice.text}</p>}
      <button type="button" className="button secondary" disabled={result?.loading} onClick={findFantlab}>{result?.loading ? 'Поиск в Фантлабе…' : 'Найти в Фантлабе'}</button>
      {result?.loading && <p className="small muted" role="status">Ищем издание по точному ISBN.</p>}
      {result && !result.loading && <div className="isbn-fantlab-results" aria-label="Результаты Фантлаба">
        {result.error ? <p className="small isbn-check-warning" role="alert">{result.error}</p> : result.editions.length ? <>
          <p className="small muted" role="status">Совпадений ISBN в Фантлабе: {result.editions.length}. Сверьте сведения об издании.</p>
          {result.editions.map(edition => <article className="isbn-fantlab-edition" key={edition.id}>
            <strong>{edition.title}</strong>
            {edition.authors.length > 0 && <p className="small">{edition.authors.join(', ')}</p>}
            <p className="small muted">{[edition.publisher, edition.year, `ISBN ${edition.isbn}`].filter(Boolean).join(' · ')}</p>
            <a href={edition.link} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer">Открыть издание</a>
            {onApply && <button type="button" className="button secondary" onClick={() => onApply(edition)}>Заполнить пустые поля</button>}
          </article>)}
        </> : <p className="small muted" role="status">В Фантлабе не найдено точного совпадения ISBN. Попробуйте другие каталоги.</p>}
        {result.warnings.map((warning, index) => <p className="small isbn-check-warning" key={index}>{warning}</p>)}
      </div>}
      <ul className="isbn-source-links">{sources.map(source => <li key={source.id}><a href={source.url} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer">{source.name}</a></li>)}</ul>
      <p className="small muted">Ссылки открывают поиск, наличие книги не подтверждено. Если поиск не подставился, скопируйте ISBN в строку сайта. В РГБ вставьте номер вручную.</p>
    </details>}
  </div>;
}
