'use client';
export interface FilterChip {key:string;label:string;onRemove:()=>void}
export default function FilterChips({items,onClear}:{items:FilterChip[];onClear:()=>void}){
 if(!items.length)return null;
 return <div className="active-filters" role="group" aria-label="Выбранные фильтры">{items.map(item=><button type="button" className="filter-chip" key={item.key} title={item.label} onClick={item.onRemove} aria-label={`Убрать фильтр: ${item.label}`}><span>{item.label}</span><span aria-hidden="true">×</span></button>)}<button type="button" className="clear-filters" onClick={onClear}>Сбросить всё</button></div>;
}
