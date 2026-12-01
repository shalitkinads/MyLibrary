'use client';
import { useId, useState } from 'react';
export default function LifeDateField({ label, value, onChange }: {
  label: string; value: string | null | undefined; onChange: (value: string | null) => void;
}) {
  const id = useId();
  const [precision, setPrecision] = useState(value ? (value.length === 4 ? 'year' : 'date') : 'unknown');
  return <fieldset className="life-date-field"><legend>{label}</legend>
    <label className="field" htmlFor={`${id}-precision`}><span className="sr-only">{label}: точность</span>
      <select id={`${id}-precision`} value={precision} onChange={e => {
        const next=e.target.value; setPrecision(next);
        onChange(next === 'year' && value ? value.slice(0,4) : null);
      }}><option value="unknown">Не указана</option><option value="year">Только год</option><option value="date">Точная дата</option></select>
    </label>
    {precision === 'year' && <label className="field" htmlFor={`${id}-year`}><span>Год</span><input id={`${id}-year`} aria-label={`${label}: год`} required inputMode="numeric" pattern="[0-9]{4}" maxLength={4} placeholder="Например, 1891" value={value || ''} onChange={e => onChange(e.target.value || null)}/></label>}
    {precision === 'date' && <label className="field" htmlFor={`${id}-date`}><span>День, месяц и год</span><input id={`${id}-date`} aria-label={`${label}: точная дата`} required type="date" min="0001-01-01" max="9999-12-31" value={value?.length === 10 ? value : ''} onChange={e => onChange(e.target.value || null)}/></label>}
  </fieldset>;
}
