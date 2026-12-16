'use client';
import {useDirtyForm} from './useDirtyForm';
import AuthorAutocomplete from './AuthorAutocomplete';
import EditionAvailability from './EditionAvailability';
import IsbnCheck from './IsbnCheck';
import { useRef, useState } from 'react';
import type { Author, Book, Edition, Reading } from '@/lib/types';
import { readingLabels } from '@/lib/types';
import { normalizeIsbn } from '@/lib/isbn';
import type { IsbnEditionMatch } from '@/lib/isbn-sources';
import { api, send, Cover, Field, Upload, Modal } from './shared';
const newEdition=():Edition=>({id:crypto.randomUUID(),publisher:'',year:'',translator:'',isbn:'',cover:'',link:'',status:'wanted',external_key:''});
const blank=()=>({title:'',authors:[] as string[],synopsis:'',original_year:'',country:'',genres:[] as string[],themes:[] as string[],reading:'unknown' as Reading,series:'',series_number:'',notes:'',cover:'',is_collection:false,editions:[newEdition()]});
export default function BookEditor({book,onClose,onSaved,onOpenExisting,onReload,knownAuthors=[],initialAuthor=''}:{knownAuthors?:Author[];initialAuthor?:string;book?:Book;onReload?:(id:string)=>Promise<void>;onClose:()=>void;onSaved:()=>Promise<void>;onOpenExisting?:(id:string)=>void}) {
 const [draft,setDraft]=useState(()=>book?{...book,authors:book.authors.map(a=>a.name)}:{...blank(),authors:initialAuthor?[initialAuthor]:[]});
 const [authors,setAuthors]=useState(draft.authors.join('; '));const [genres,setGenres]=useState(draft.genres.join('; '));const [themes,setThemes]=useState(draft.themes.join('; '));
 const[duplicateId,setDuplicateId]=useState('');const[conflict,setConflict]=useState(false);
 const [busy,setBusy]=useState(false);const [error,setError]=useState('');const [query,setQuery]=useState('');const [matches,setMatches]=useState<any[]>([]);const [searchBusy,setSearchBusy]=useState(false);const [searchError,setSearchError]=useState('');const [notice,setNotice]=useState('');
 const snapshot=JSON.stringify({draft,authors,genres,themes});
 const baseline=useRef(snapshot);
 const {canDiscard,markSaved}=useDirtyForm(snapshot!==baseline.current,busy);
 const close=async()=>{if(await canDiscard())onClose();};
 const set=(key:string,value:unknown)=>setDraft(d=>({...d,[key]:value}));
 const edition=(index:number,key:string,value:string)=>setDraft(d=>({...d,editions:d.editions.map((e,i)=>i===index?{...e,[key]:value}:e)}));
 const split=(s:string)=>s.split(';').map(s=>s.trim()).filter(Boolean);
 function applyIsbnMatch(id:string,match:IsbnEditionMatch){
  setDraft(current=>({...current,title:current.title.trim()?current.title:match.title||current.title,editions:current.editions.map(ed=>ed.id===id?{...ed,publisher:ed.publisher.trim()?ed.publisher:match.publisher||ed.publisher,year:ed.year.trim()?ed.year:match.year||ed.year,link:ed.link.trim()?ed.link:match.link||ed.link}:ed)}));
  if(!initialAuthor&&!split(authors).length&&match.authors.length)setAuthors(match.authors.join('; '));
  setNotice('Сведения из Фантлаба применены только к пустым полям. Проверьте их перед сохранением.');
 }

 async function selectMatch(match:any){
  setSearchBusy(true);setSearchError('');setNotice('');
  try{
    const data=await api(`metadata?key=${encodeURIComponent(match.key||'')}&edition=${encodeURIComponent(match.editionKey||'')}`);
    const e={...newEdition(),...(data.edition||{}),isbn:data.edition?.isbn||match.isbn||'',cover:data.edition?.cover||match.cover||'',external_key:data.edition?.external_key||match.key||''};
    setDraft(d=>({...d,title:book?d.title:data.title||match.title||d.title,original_year:book?d.original_year:data.original_year||match.original_year||'',synopsis:book?d.synopsis:data.synopsis||'',cover:book?d.cover:data.cover||match.cover||'',editions:book?[...d.editions,e]:[e]}));
    const names=data.authors?.length?data.authors:match.authors;if(names?.length&&!initialAuthor&&(!book||!authors.trim()))setAuthors(names.join('; '));setMatches([]);
    setNotice(['Сведения загружены. Проверьте их перед сохранением.',...(data.warnings||[])].join(' '));
  }catch(err){setSearchError((err as Error).message);}finally{setSearchBusy(false);}
 }
 async function findBook(){
  setSearchBusy(true);setSearchError('');setNotice('');setMatches([]);
  try{
   const isbn=normalizeIsbn(query);const found=await api(`lookup?q=${encodeURIComponent(query)}`);
   if(isbn&&found.length===1){await selectMatch(found[0]);}
   else if(found.length){setMatches(found);setNotice('Выберите нужную книгу, чтобы заполнить поля.');}
   else if(isbn){
    if(!book)setDraft(d=>({...d,editions:d.editions.map((e,i)=>i===0&&!e.isbn?{...e,isbn}:e)}));
    setNotice(`ISBN ${isbn} отсутствует в Open Library. ${!book?'Номер перенесён в поле ISBN. ':''}Остальные сведения можно заполнить вручную или попробовать поиск по названию.`);
   }else setNotice('Книга не найдена в Open Library. Попробуйте другое название или заполните сведения вручную.');
  }catch(err){setSearchError((err as Error).message);}finally{setSearchBusy(false);}
 }
 return <Modal title={book?'Редактировать книгу':'Добавить книгу'} onClose={close} wide>
  <div className="lookup-box"><p className="eyebrow">НАЙТИ СВЕДЕНИЯ</p><div className="inline"><input aria-label="Название или ISBN" placeholder="Название, автор или ISBN" value={query} onChange={e=>setQuery(e.target.value)} onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();document.getElementById('lookup-button')?.click();}}}/><button id="lookup-button" className="button secondary" disabled={searchBusy||query.trim().length<2} onClick={findBook}>{searchBusy?'Поиск…':'Найти'}</button></div><p className="muted small">Open Library · ISBN заполняет доступные сведения об издании. Не все русскоязычные книги есть в этом каталоге.</p>
  {normalizeIsbn(query)&&<IsbnCheck value={query}/>}
  {matches.length>0&&<div className="search-results">{matches.map((m,i)=><button key={i} className="result" onClick={()=>selectMatch(m)} disabled={searchBusy}><Cover src={m.cover} title={m.title} small/><span><strong>{m.title}</strong><small>{m.authors?.join(', ')} {m.original_year}</small></span><span>Выбрать</span></button>)}</div>}{searchError&&<p className="error" role="alert">{searchError}</p>}{notice&&<p className="muted small" role="status">{notice}</p>}</div>
  <form onSubmit={async e=>{e.preventDefault();setBusy(true);setError('');setDuplicateId('');setConflict(false);try{await api(book?`books/${book.id}`:'books',send(book?'PUT':'POST',{...draft,authors:split(authors),genres:split(genres),themes:split(themes),expected_updated_at:book?.updated_at}));baseline.current=snapshot;markSaved();await onSaved();onClose();}catch(err){setError((err as Error).message);setConflict((err as {status?:number;data?:{duplicate_book_id?:string}}).status===409&&!(err as {data?:{duplicate_book_id?:string}}).data?.duplicate_book_id);setDuplicateId((err as {data?:{duplicate_book_id?:string}}).data?.duplicate_book_id||'');}finally{setBusy(false);}}}>
   <fieldset className="form-fields" disabled={busy}><div className="form-grid"><Field label="Название *"><input required value={draft.title} onChange={e=>set('title',e.target.value)}/></Field><AuthorAutocomplete value={authors} onChange={setAuthors} authors={knownAuthors}/>
   <Field label="Год оригинальной публикации"><input value={draft.original_year} onChange={e=>set('original_year',e.target.value)}/></Field><Field label="Страна"><input value={draft.country} onChange={e=>set('country',e.target.value)}/></Field>
   <Field label="Жанры — через точку с запятой"><input value={genres} onChange={e=>setGenres(e.target.value)} list="known-genres"/></Field><Field label="Темы — через точку с запятой"><input value={themes} onChange={e=>setThemes(e.target.value)} list="known-themes"/></Field>
   <div className="book-status-row"><Field label="Чтение"><select value={draft.reading} onChange={e=>set('reading',e.target.value)}>{Object.entries(readingLabels).map(([v,l])=><option value={v} key={v}>{l}</option>)}</select></Field><EditionAvailability editions={draft.editions} disabled={busy} onChange={(id,status)=>setDraft(current=>({...current,editions:current.editions.map(ed=>ed.id===id?{...ed,status}:ed)}))}/></div><Field label="Серия"><input value={draft.series} onChange={e=>set('series',e.target.value)}/></Field><Field label="Номер в серии"><input value={draft.series_number} onChange={e=>set('series_number',e.target.value)}/></Field>
   <label className="check"><input type="checkbox" checked={draft.is_collection} onChange={e=>set('is_collection',e.target.checked)}/> Сборник / комплект</label></div>
   <Field label="Синопсис"><textarea rows={5} value={draft.synopsis} onChange={e=>set('synopsis',e.target.value)}/></Field>
   <div className="inline cover-picker"><Cover src={draft.cover} title={draft.title} small/><Upload label="Основная обложка" onUploaded={url=>set('cover',url)}/>{draft.cover&&<button type="button" className="text-button" onClick={()=>set('cover','')}>Убрать</button>}</div>
   <div className="section-heading"><h3>Издания <span className="muted">{draft.editions.length}</span></h3><button type="button" className="button secondary" onClick={()=>set('editions',[...draft.editions,newEdition()])}>＋ Издание</button></div>
   <p className="muted small">Пустые сведения означают «Издание не уточнено». Наличие и покупка относятся к каждому изданию отдельно.</p>
   {draft.editions.map((ed,i)=><fieldset className="edition-editor" key={ed.id}><legend>Издание {i+1}</legend><div className="edition-editor-layout"><div><Cover src={ed.cover} title={draft.title} small/><Upload label="Загрузить обложку" onUploaded={url=>edition(i,'cover',url)}/>{ed.cover&&<><button type="button" className="text-button" onClick={()=>set('cover',ed.cover)}>Сделать основной</button><button type="button" className="text-button" onClick={()=>edition(i,'cover','')}>Убрать обложку</button></>}</div><div className="form-grid">
    {([['publisher','Издательство'],['year','Год издания'],['translator','Переводчик'],['isbn','ISBN'],['link','Ссылка на издание']] as const).map(([key,label])=><div key={key}><Field label={label}><input value={ed[key]} onChange={e=>edition(i,key,e.target.value)}/></Field>{key==='isbn'&&<IsbnCheck value={ed.isbn} onApply={match=>applyIsbnMatch(ed.id,match)}/>}</div>)}
    </div></div><button type="button" className="text-button danger" onClick={()=>set('editions',draft.editions.filter((_,j)=>j!==i))}>Удалить издание из формы</button></fieldset>)}
   <Field label="Личные заметки и сведения из списка"><textarea rows={3} value={draft.notes} onChange={e=>set('notes',e.target.value)}/></Field>
   </fieldset>{error&&<p className="error" role="alert">{error}</p>}{conflict&&book&&onReload&&<button type="button" className="button secondary" disabled={busy} onClick={async()=>{if(!await canDiscard())return;setBusy(true);try{await onReload(book.id);}catch(err){setError((err as Error).message);}finally{setBusy(false);}}}>Открыть свежую версию</button>}{duplicateId&&onOpenExisting&&<button type="button" className="button secondary" onClick={async()=>{if(await canDiscard())onOpenExisting(duplicateId);}}>Открыть существующую книгу</button>}<footer className="form-footer"><button type="button" className="button secondary" onClick={close}>Отмена</button><button className="button primary" disabled={busy||searchBusy}>{busy?'Сохранение…':'Сохранить книгу'}</button></footer>
  </form>
 </Modal>;
}
