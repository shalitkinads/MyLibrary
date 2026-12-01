'use client';
import {useEffect} from 'react';
export default function PawCursor(){
 useEffect(()=>{
  const root=document.documentElement;
  const release=()=>root.classList.remove('paw-pressed');
  const press=(event:PointerEvent)=>{if(event.pointerType==='mouse'&&event.button===0)root.classList.add('paw-pressed');};
  const move=(event:PointerEvent)=>{if(event.pointerType==='mouse'&&!(event.buttons&1))release();};
  const visibility=()=>{if(document.hidden)release();};
  const variables=['--library-paw-cursor','--library-paw-link','--library-paw-pressed','--library-paw-link-pressed'];
  const paw=new Image();
  let disposed=false;
  paw.onload=()=>{
   if(disposed)return;
   const cursors=variables.map((_,index)=>{
    const canvas=document.createElement('canvas');canvas.width=34;canvas.height=38;
    const context=canvas.getContext('2d');if(!context)return null;
    const pressed=index>=2;const hover=index%2===1;
    const scale=Math.min(32/paw.naturalWidth,36/paw.naturalHeight);
    const width=paw.naturalWidth*scale*(pressed?.92:1),height=paw.naturalHeight*scale*(pressed?.84:1);
    context.filter=hover?'saturate(1.12) contrast(1.03)':'none';
    context.drawImage(paw,(34-width)/2,38-height-1,width,height);
    return `url("${canvas.toDataURL('image/png')}") 17 16`;
   });
   cursors.forEach((value,index)=>{if(value)root.style.setProperty(variables[index],value);});
  };
  paw.src='/brand/kitten-paw-v1.png';
  window.addEventListener('pointerdown',press,true);
  window.addEventListener('pointerup',release,true);
  window.addEventListener('pointercancel',release,true);
  window.addEventListener('pointermove',move,true);
  window.addEventListener('blur',release);
  document.addEventListener('visibilitychange',visibility);
  return()=>{disposed=true;paw.onload=null;release();variables.forEach(name=>root.style.removeProperty(name));window.removeEventListener('pointerdown',press,true);window.removeEventListener('pointerup',release,true);window.removeEventListener('pointercancel',release,true);window.removeEventListener('pointermove',move,true);window.removeEventListener('blur',release);document.removeEventListener('visibilitychange',visibility);};
 },[]);
 return null;
}
