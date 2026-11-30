'use client';
import {useEffect,useRef,useState} from 'react';
import Image from 'next/image';
export default function KittenMascot(){
 const[meowing,setMeowing]=useState(false);
 const audioRef=useRef<HTMLAudioElement|null>(null);
 useEffect(()=>{
  const audio=new Audio('/audio/kitten-meow-quiet.wav');audio.preload='auto';audio.volume=.85;audioRef.current=audio;
  return()=>{audio.pause();audio.removeAttribute('src');audio.load();audioRef.current=null;};
 },[]);
 function meow(){
  if(meowing)return;
  setMeowing(true);
  const audio=audioRef.current;
  if(audio){audio.pause();audio.currentTime=0;void audio.play().catch(()=>{});}
 }
 const[ready,setReady]=useState(false);
 useEffect(()=>{if(!meowing)return;const timer=setTimeout(()=>setMeowing(false),850);return()=>clearTimeout(timer);},[meowing]);
 return <button type="button" className={`kitten-mascot${meowing?' is-meowing':''}`} aria-label="Котёнок — мяукнуть" title="Нажмите — котёнок мяукнет" aria-pressed={meowing} disabled={!ready} onClick={meow}><Image className="brand-kitten kitten-rest" src="/brand/shalitkin-kitten-v3.png" width={56} height={84} alt="" aria-hidden="true" priority/><Image className="brand-kitten kitten-meow" src="/brand/shalitkin-kitten-meow-v1.png" width={56} height={84} alt="" aria-hidden="true" priority onLoad={()=>setReady(true)}/></button>;
}
