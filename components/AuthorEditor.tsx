'use client';
import LibraryImage from './LibraryImage';
import {useDirtyForm} from './useDirtyForm';
import { useRef, useState } from 'react';
import type { Author } from '@/lib/types';
import { api, send, Field, Modal, Upload } from './shared';
import LifeDateField from './LifeDateField';

export default function AuthorEditor({onClose,onSaved}:{onClose:()=>void;onSaved:(id:string)=>Promise<void>}) {
 const[draft,setDraft]=useState<Omit<Author,'id'>>({name:'',website:'',bio:'',photo:'',external_key:'',birth_date:null,death_date:null});
 const[busy,setBusy]=useState(false);const[error,setError]=useState('');
 const snapshot=JSON.stringify(draft);const baseline=useRef(snapshot);const{canDiscard,markSaved}=useDirtyForm(snapshot!==baseline.current,busy);const close=async()=>{if(await canDiscard())onClose();};
 return <Modal title="Добавить автора" onClose={close}>
  <form onSubmit={async e=>{
   e.preventDefault();setBusy(true);setError('');
   try{const result=await api<{id:string}>('authors',send('POST',draft));baseline.current=snapshot;markSaved();await onSaved(result.id);}
   catch(err){setError((err as Error).message);}finally{setBusy(false);}
  }}>
   <p className="muted">Достаточно имени. Остальные сведения и книги можно добавить позже.</p>
   <fieldset disabled={busy} style={{border:0,padding:0,margin:0,minWidth:0}}>
    <Field label="Имя автора"><input required maxLength={500} value={draft.name} onChange={e=>setDraft({...draft,name:e.target.value})}/></Field>
    <div className="form-grid">
     <LifeDateField label="Дата рождения" value={draft.birth_date} onChange={birth_date=>setDraft({...draft,birth_date})}/>
     <LifeDateField label="Дата смерти" value={draft.death_date} onChange={death_date=>setDraft({...draft,death_date})}/>
    </div>
    <Field label="Официальный личный сайт"><input type="url" maxLength={2000} placeholder="https://" value={draft.website||''} onChange={e=>setDraft({...draft,website:e.target.value})}/></Field><label className="check"><input type="checkbox" checked={!!draft.is_favorite} onChange={e=>setDraft({...draft,is_favorite:e.target.checked})}/>Любимый автор</label><Field label="Биография"><textarea rows={5} maxLength={10000} value={draft.bio} onChange={e=>setDraft({...draft,bio:e.target.value})}/></Field>
    <div className="author-photo-preview">
     {draft.photo&&<LibraryImage className="photo-preview" src={draft.photo} alt="Выбранная фотография"/>}
     <Upload label="Загрузить фотографию" onUploaded={photo=>setDraft(current=>({...current,photo}))}/>
     {draft.photo&&<button type="button" className="text-button" onClick={()=>setDraft({...draft,photo:''})}>Убрать фото</button>}
    </div>
   </fieldset>
   {error&&<p className="error" role="alert">{error}</p>}
   <div className="form-footer"><button type="button" className="button secondary" disabled={busy} onClick={close}>Отмена</button><button className="button primary" disabled={busy||!draft.name.trim()}>{busy?'Сохраняем…':'Создать автора'}</button></div>
  </form>
 </Modal>;
}
