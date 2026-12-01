'use client';
import {useEffect,useState} from 'react';
export default function LibraryImage({src,alt,className,sizes='150px',onError}:{src:string;alt:string;className?:string;sizes?:string;onError?:()=>void}){
 const[original,setOriginal]=useState(false);
 useEffect(()=>setOriginal(false),[src]);
 const local=/^\/api\/files\/[a-f0-9-]+\.(jpg|png|webp|gif)$/.test(src);
 const preview=(width:number)=>src.replace('/api/files/','/api/thumbnails/')+'?w='+width;
 return <img src={local&&!original?preview(384):src} srcSet={local&&!original?[128,256,384,640].map(w=>`${preview(w)} ${w}w`).join(', '):undefined} sizes={local&&!original?sizes:undefined} alt={alt} className={className} loading="lazy" decoding="async" onError={()=>{if(local&&!original)setOriginal(true);else onError?.();}}/>;
}
