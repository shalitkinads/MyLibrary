'use client';
import { useState } from 'react';
export default function FavoriteAuthorButton({favorite,name,onToggle,kind='author'}:{favorite:boolean;name:string;onToggle:()=>Promise<void>;kind?:'author'|'book'}){
 const [busy,setBusy]=useState(false);
 return <button type="button" className={`favorite-author${favorite?' is-favorite':''}`} aria-pressed={favorite} aria-busy={busy} disabled={busy} title={kind==='book'?(favorite?'Убрать из любимых книг':'Любимая книга'):(favorite?'Убрать из любимых авторов':'Любимый автор')} aria-label={`${favorite?'Убрать из любимых':'Добавить в любимые'}: ${name}`} onClick={async e=>{e.preventDefault();e.stopPropagation();setBusy(true);try{await onToggle();}finally{setBusy(false);}}}>
  <svg width="24" height="24" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><ellipse cx="4.7" cy="9" rx="2.5" ry="3.3" transform="rotate(-28 4.7 9)"/><ellipse cx="9.2" cy="4.9" rx="2.5" ry="3.3" transform="rotate(-8 9.2 4.9)"/><ellipse cx="15.4" cy="4.9" rx="2.5" ry="3.3" transform="rotate(8 15.4 4.9)"/><ellipse cx="19.9" cy="9" rx="2.5" ry="3.3" transform="rotate(28 19.9 9)"/><path d="M5.5 18.1c0-2.3 2.4-3.8 3.9-6 1.3-1.8 4-1.8 5.3 0 1.5 2.2 3.8 3.7 3.8 6 0 3.6-3.6 4.1-6.5 2.7-2.9 1.4-6.5.9-6.5-2.7Z"/></svg>
 </button>;
}
