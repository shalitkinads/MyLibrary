'use client';
import { useEffect,useState } from 'react';
export default function CompactSearch({mode,value,onChange}:{mode:'catalog'|'authors';value:string;onChange:(value:string)=>void}){
 const [visible,setVisible]=useState(false),[focused,setFocused]=useState(false);const shown=visible||focused;const selector=mode==='catalog'?'.catalog-controls':'.authors-controls';
 useEffect(()=>{
  const anchor=document.querySelector(selector);setVisible(false);if(!anchor)return;
  const observer=new IntersectionObserver(([entry])=>setVisible(!entry.isIntersecting&&entry.boundingClientRect.bottom<=12),{rootMargin:'-12px 0px 0px 0px'});
  observer.observe(anchor);return()=>observer.disconnect();
 },[selector]);
 return <div className="compact-search-slot"><div className={`compact-search${shown?' is-visible':''}`} inert={!shown} aria-hidden={!shown} onFocusCapture={()=>setFocused(true)} onBlurCapture={e=>{if(!e.currentTarget.contains(e.relatedTarget as Node|null))setFocused(false);}}>
  <label className="search"><span aria-hidden="true">⌕</span><input type="search" value={value} onChange={e=>onChange(e.target.value)} aria-label={mode==='catalog'?'Закреплённый поиск по библиотеке':'Закреплённый поиск по авторам'} placeholder={mode==='catalog'?'Книга, автор или ISBN':'Имя или фамилия автора'}/></label>
  <button type="button" className="button secondary" onClick={()=>{setFocused(false);document.querySelector(selector)?.scrollIntoView({block:'start',behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});document.querySelector<HTMLInputElement>(selector+' input')?.focus({preventScroll:true});}}>К фильтрам</button>
 </div></div>;
}
