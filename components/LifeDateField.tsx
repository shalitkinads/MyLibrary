'use client';
import { useId, useLayoutEffect, useRef } from 'react';
import { formatLifeDateInput, parseLifeDateInput } from '@/lib/life-dates';
export default function LifeDateField({ label, value, onChange }: {
  label: string; value: string | null | undefined; onChange: (value: string | null) => void;
}) {
  const id = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const text = formatLifeDateInput(value);
  const invalid = parseLifeDateInput(text) === undefined;
  const message = 'Укажите существующую дату в формате ДД.ММ.ГГГГ или ГГГГ-ММ-ДД, только год из четырёх цифр либо очистите поле.';
  useLayoutEffect(() => { inputRef.current?.setCustomValidity(invalid ? message : ''); }, [invalid]);
  return <fieldset className="life-date-field"><legend>{label}</legend>
    <label className="field" htmlFor={id}><span className="sr-only">{label}</span>
      <input ref={inputRef} id={id} type="text" placeholder="Не указано" aria-describedby={`${id}-help`}
        aria-invalid={invalid || undefined} value={text} onChange={event => {
          const next = parseLifeDateInput(event.target.value);
          event.target.setCustomValidity(next === undefined ? message : '');
          onChange(next === undefined ? event.target.value : next);
        }}/>
    </label>
    <p id={`${id}-help`} className="small muted">ДД.ММ.ГГГГ, ГГГГ-ММ-ДД или только год.</p>
  </fieldset>;
}
