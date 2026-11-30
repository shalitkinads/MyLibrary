'use client';
import {useEffect,useRef,useState} from 'react';
import {Modal} from './shared';
export default function UnsavedChangesDialog(){
 const[request,setRequest]=useState<{finish:(leave:boolean)=>void}|null>(null);const current=useRef(request);current.current=request;
 useEffect(()=>{const show=(event:Event)=>{event.preventDefault();const detail=(event as CustomEvent<{finish:(leave:boolean)=>void}>).detail;setRequest({finish:detail.finish});};window.addEventListener('library:discard-confirmation',show);return()=>{window.removeEventListener('library:discard-confirmation',show);current.current?.finish(false);};},[]);
 const finish=(leave:boolean)=>{request?.finish(leave);setRequest(null);};
 return request?<div className="discard-confirmation"><Modal title="Несохранённые изменения" onClose={()=>finish(false)}><p>В форме есть несохранённые изменения. Если выйти, они пропадут.</p><div className="form-footer"><button type="button" className="button secondary" onClick={()=>finish(false)}>Продолжить редактирование</button><button type="button" className="button primary" onClick={()=>finish(true)}>Выйти без сохранения</button></div></Modal></div>:null;
}
