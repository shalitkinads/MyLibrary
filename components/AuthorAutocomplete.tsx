'use client';

import { useId, useLayoutEffect, useRef, useState } from 'react';
import { insertAuthor, suggestAuthors, type AuthorOption } from '@/lib/author-autocomplete';

export default function AuthorAutocomplete({ value, onChange, authors }: {
  value: string;
  onChange: (value: string) => void;
  authors: readonly AuthorOption[];
}) {
  const id = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const pendingCaret = useRef<number | null>(null);
  const [caret, setCaret] = useState(value.length);
  const [expanded, setExpanded] = useState(false);
  const [active, setActive] = useState(0);
  const [composing, setComposing] = useState(false);
  const matches = suggestAuthors(authors, value, caret);
  const open = expanded && !composing && matches.length > 0;
  const activeIndex = Math.min(active, Math.max(0, matches.length - 1));

  useLayoutEffect(() => {
    if (pendingCaret.current !== null) {
      inputRef.current?.setSelectionRange(pendingCaret.current, pendingCaret.current);
      pendingCaret.current = null;
    }
  });
  useLayoutEffect(() => {
    if (open) listRef.current?.children[activeIndex]?.scrollIntoView({ block: 'nearest' });
  }, [open, activeIndex]);

  function choose(author: AuthorOption) {
    const next = insertAuthor(value, inputRef.current?.selectionStart ?? caret, author.name);
    pendingCaret.current = next.caret;
    onChange(next.value);
    setCaret(next.caret);
    inputRef.current?.focus({ preventScroll: true });
    setExpanded(false);
    setActive(0);
  }

  return <div className="field author-autocomplete" onBlur={event => {
    if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setExpanded(false);
  }}>
    <label htmlFor={id}>Авторы — через точку с запятой</label>
    <div className="author-autocomplete-control">
      <input ref={inputRef} id={id} role="combobox" aria-autocomplete="list" aria-expanded={open}
        aria-controls={open ? `${id}-list` : undefined}
        aria-activedescendant={open ? `${id}-option-${activeIndex}` : undefined}
        aria-describedby={`${id}-help`} autoComplete="off" spellCheck={false}
        value={value} placeholder="Автор; Соавтор"
        onChange={event => {
          onChange(event.target.value);
          setCaret(event.target.selectionStart ?? event.target.value.length);
          setActive(0);
          setExpanded(true);
        }}
        onFocus={event => { setCaret(event.target.selectionStart ?? value.length); setExpanded(true); setActive(0); }}
        onClick={event => { setCaret(event.currentTarget.selectionStart ?? value.length); setExpanded(true); setActive(0); }}
        onSelect={event => {
          const position = event.currentTarget.selectionStart ?? value.length;
          if (position !== caret) { setCaret(position); setActive(0); }
        }}
        onCompositionStart={() => setComposing(true)} onCompositionEnd={() => setComposing(false)}
        onKeyDown={event => {
          if (event.nativeEvent.isComposing || composing) {
            if (event.key === 'Escape') event.stopPropagation();
            return;
          }
          if (event.key === 'Escape' && open) {
            event.preventDefault(); event.stopPropagation(); setExpanded(false);
          } else if ((event.key === 'ArrowDown' || event.key === 'ArrowUp') && matches.length) {
            event.preventDefault();
            setExpanded(true);
            setActive(open ? (activeIndex + (event.key === 'ArrowDown' ? 1 : matches.length - 1)) % matches.length : event.key === 'ArrowDown' ? 0 : matches.length - 1);
          } else if (event.key === 'Enter' && open) {
            event.preventDefault(); choose(matches[activeIndex]);
          } else if (event.key === 'Tab') {
            setExpanded(false);
          }
        }} />
      {open && <div ref={listRef} id={`${id}-list`} className="author-autocomplete-list" role="listbox" aria-label="Авторы из библиотеки">
        {matches.map((author, index) => <button key={author.id} id={`${id}-option-${index}`}
          type="button" role="option" tabIndex={-1} aria-selected={index === activeIndex}
          className="author-autocomplete-option"
          onMouseDown={event => event.preventDefault()}
          onMouseEnter={() => setActive(index)} onClick={() => choose(author)}>{author.name}</button>)}
      </div>}
    </div>
    <p id={`${id}-help`} className="small muted author-autocomplete-help">Начните вводить имя или фамилию и выберите автора из подсказок. Нового автора можно вписать вручную. Соавторов разделяйте точкой с запятой.</p>
  </div>;
}
