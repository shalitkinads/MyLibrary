'use client';
export interface FilterOption { value:string; label:string }
export default function FilterSelect({label,value,onChange,options}:{label:string;value:string;onChange:(value:string)=>void;options:FilterOption[]}) {
 const selected=options.find(option=>option.value===value)?.label||options[0]?.label||'';
 return <label className="filter-select">
  <span className="filter-select-value" aria-hidden="true" title={selected}>{selected}</span>
  <span className="filter-select-chevron" aria-hidden="true"/>
  <select aria-label={label} value={value} onChange={event=>onChange(event.target.value)}>
   {options.map(option=><option value={option.value} key={option.value}>{option.label}</option>)}
  </select>
 </label>;
}
