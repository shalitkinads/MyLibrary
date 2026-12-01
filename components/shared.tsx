'use client';
import LibraryImage from './LibraryImage';
import { useEffect, useRef, useState } from 'react';
export async function api<T = any>(path: string, options: RequestInit = {}): Promise<T> {
  const response=await fetch(`/api/${path}`, { ...options, headers: options.body instanceof FormData ? options.headers : { 'Content-Type':'application/json', ...options.headers } });
  const data=await response.json();
  if(!response.ok)throw Object.assign(new Error(data.error || 'Не удалось выполнить запрос'),{status:response.status,data});return data;
}
export const send=(method:string,body:unknown):RequestInit=>({method,body:JSON.stringify(body)});
export function Cover({src,title,small=false}:{src?:string;title:string;small?:boolean}) {
  const [failed,setFailed]=useState(false);
  useEffect(()=>setFailed(false),[src]);
  return <div className={`cover ${small?'cover-small':''}`}>{src&&!failed?<LibraryImage src={src} alt={`Обложка: ${title}`} sizes={small?'96px':'(max-width:700px) 42vw, 230px'} onError={()=>setFailed(true)}/>:<div className="cover-placeholder"><span className="cover-rule"/><span>{title || 'Без обложки'}</span><span className="cover-rule"/></div>}</div>;
}
export function Field({label,children}:{label:string;children:React.ReactNode}) { return <label className="field"><span>{label}</span>{children}</label>; }
export function Upload({label,onUploaded}:{label:string;onUploaded:(url:string)=>void}) {
 const [busy,setBusy]=useState(false);const [error,setError]=useState('');
 return <div className="upload"><label className="button subtle">{busy?'Загрузка…':label}<input type="file" accept="image/jpeg,image/png,image/webp,image/gif" disabled={busy} onChange={async e=>{
  const file=e.target.files?.[0];if(!file)return;setBusy(true);setError('');
  try{const form=new FormData();form.set('file',file);onUploaded((await api('upload',{method:'POST',body:form})).url);}catch(err){setError((err as Error).message);}finally{setBusy(false);e.target.value='';}
 }}/></label>{error&&<p role="alert" className="error">{error}</p>}</div>;
}
let modalCount=0;let originalOverflow='';
export function Modal({title,children,onClose,wide=false}:{title:string;children:React.ReactNode;onClose:()=>void;wide?:boolean}) {
 const ref=useRef<HTMLElement>(null);
 useEffect(()=>{const previous=document.activeElement as HTMLElement;if(modalCount===0)originalOverflow=document.body.style.overflow;modalCount++;document.body.style.overflow='hidden';return()=>{modalCount=Math.max(0,modalCount-1);if(modalCount===0)document.body.style.overflow=originalOverflow;if(previous?.isConnected)previous.focus({preventScroll:true});};},[]);
 return <div className="overlay" onKeyDown={e=>{if(e.key==='Escape'){e.preventDefault();e.stopPropagation();onClose();}if(e.key==='Tab'){e.stopPropagation();const elements=Array.from(ref.current?.querySelectorAll<HTMLElement>('button:not([disabled]),a[href],input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex="0"]')||[]).filter(el=>el.getClientRects().length);const first=elements[0],last=elements.at(-1);if(e.shiftKey&&document.activeElement===first){e.preventDefault();last?.focus();}else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first?.focus();}}}}><section ref={ref} className={`modal ${wide?'wide':''}`} role="dialog" aria-modal="true" aria-label={title}><header className="modal-header"><h2>{title}</h2><button className="icon-button" aria-label="Закрыть" onClick={onClose} autoFocus>×</button></header>{children}</section></div>;
}
