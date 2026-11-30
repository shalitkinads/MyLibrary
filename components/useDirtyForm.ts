'use client';
import {useEffect,useRef} from 'react';
type Guard={dirty:boolean;busy:boolean};
const forms=new Set<Guard>();let approved=false;let approvalTimer:ReturnType<typeof setTimeout>|undefined;
let pending:Promise<boolean>|null=null;
export function askDiscardChanges(){
 if(pending)return pending;
 const promise=new Promise<boolean>(resolve=>{const event=new CustomEvent('library:discard-confirmation',{cancelable:true,detail:{finish:resolve}});window.dispatchEvent(event);if(!event.defaultPrevented)resolve(false);});
 pending=promise;void promise.then(()=>{if(pending===promise)pending=null;});return promise;
}
export async function canNavigateAway(){
 if([...forms].some(g=>g.busy))return false;
 if(![...forms].some(g=>g.dirty))return true;
 const leave=await askDiscardChanges();
 if(leave){approved=true;clearTimeout(approvalTimer);approvalTimer=setTimeout(()=>{approved=false;},1000);}
 return leave;
}
function beforeUnload(event:BeforeUnloadEvent){if(!approved&&[...forms].some(g=>g.dirty||g.busy)){event.preventDefault();event.returnValue='';}}
function anchorClick(event:MouseEvent){
 if(event.defaultPrevented||event.button!==0||event.metaKey||event.ctrlKey||event.shiftKey||event.altKey)return;
 const link=(event.target as Element)?.closest?.('a[href]') as HTMLAnchorElement|null;
 if(!link||link.target==='_blank'||link.hasAttribute('download'))return;
 const url=new URL(link.href,location.href);
 if(url.pathname.startsWith('/api/')||(url.pathname===location.pathname&&url.search===location.search&&url.hash))return;
 if([...forms].some(g=>g.dirty||g.busy)){event.preventDefault();event.stopPropagation();void canNavigateAway().then(leave=>{if(leave)location.assign(link.href);});}
}
export function useDirtyForm(dirty:boolean,busy:boolean){
 const saved=useRef(false);const guard=useRef<Guard>({dirty,busy});guard.current.dirty=dirty&&!saved.current;guard.current.busy=busy&&!saved.current;
 useEffect(()=>{if(!busy)saved.current=false;},[busy]);
 useEffect(()=>{const g=guard.current;forms.add(g);if(forms.size===1){window.addEventListener('beforeunload',beforeUnload);document.addEventListener('click',anchorClick,true);}return()=>{forms.delete(g);if(!forms.size){window.removeEventListener('beforeunload',beforeUnload);document.removeEventListener('click',anchorClick,true);}};},[]);
 return {canDiscard:async()=>!guard.current.busy&&(!guard.current.dirty||await askDiscardChanges()),markSaved:()=>{saved.current=true;guard.current.dirty=false;guard.current.busy=false;}};
}
