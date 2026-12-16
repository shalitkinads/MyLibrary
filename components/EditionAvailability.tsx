'use client';

import type { Edition, EditionStatus } from '@/lib/types';
import { statusLabels } from '@/lib/types';

export default function EditionAvailability({ editions, disabled = false, onChange }: {
  editions: readonly Edition[];
  disabled?: boolean;
  onChange: (id: string, status: EditionStatus) => void;
}) {
  function control(edition: Edition) {
    return <select disabled={disabled} value={edition.status}
      onChange={event => onChange(edition.id, event.target.value as EditionStatus)}>
      {Object.entries(statusLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
    </select>;
  }

  if (editions.length === 1) return <label className="field"><span>Наличие</span>{control(editions[0])}</label>;

  return <fieldset className="edition-availability" disabled={disabled}>
    <legend>Наличие</legend>
    {editions.length ? <div className="edition-availability-list">
      {editions.map((edition, index) => <label className="field" key={edition.id}>
        <span>{[`Издание ${index + 1}`, edition.publisher, edition.year].filter(Boolean).join(' · ')}</span>
        {control(edition)}
      </label>)}
    </div> : <p className="small muted">Издания пока не добавлены.</p>}
  </fieldset>;
}
