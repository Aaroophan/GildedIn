'use client';
/** Original GildedIn's pointer-following tech-corner motif, gated by user motion
 * preference and fine-pointer support. Never installed in editor interfaces. */
import {useEffect,useRef,useState} from 'react';
import {useMotionSettings} from './motion-settings.tsx';
export function OGCursorTechCorners(){
  const {motion,reducedMotion}=useMotionSettings();
  const element=useRef<HTMLDivElement>(null);
  const [available,setAvailable]=useState(false);
  useEffect(()=>{
    const fine=window.matchMedia('(pointer: fine)');
    const update=()=>setAvailable(fine.matches&&!reducedMotion&&motion!=='off');
    update();fine.addEventListener('change',update);
    return()=>fine.removeEventListener('change',update);
  },[motion,reducedMotion]);
  useEffect(()=>{
    if(!available)return;
    const holder=element.current;if(!holder)return;
    document.body.classList.add('gi-original-cursor-enabled');
    const move=(event:PointerEvent)=>{
      if(event.pointerType==='touch')return;
      holder.style.transform=`translate3d(${event.clientX-14}px, ${event.clientY-14}px, 0)`;
      holder.style.opacity='1';
    };
    const hide=()=>{holder.style.opacity='0';};
    window.addEventListener('pointermove',move,{passive:true});
    document.addEventListener('pointerleave',hide);
    window.addEventListener('blur',hide);
    return()=>{
      document.body.classList.remove('gi-original-cursor-enabled');
      window.removeEventListener('pointermove',move);document.removeEventListener('pointerleave',hide);
      window.removeEventListener('blur',hide);
    };
  },[available]);
  return available?<div ref={element} className="gi-original-cursor" aria-hidden="true">
    <i/><i/><i/><i/><span/></div>:null;
}
