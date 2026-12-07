'use client';
/** Small pointer tilt from the original dossier card, with no new dependency.
 * No DOM read until a genuine pointer event; reduced motion / touch / off disable it. */
import {useEffect,useRef,useState} from 'react';
import type {PointerEvent,ReactNode} from 'react';
export function OGDossierTilt({children}:{children:ReactNode}){
  const holder=useRef<HTMLDivElement>(null),[allowed,setAllowed]=useState(false);
  useEffect(()=>{
    const fine=window.matchMedia('(pointer: fine)');
    const reduced=window.matchMedia('(prefers-reduced-motion: reduce)');
    const update=()=>setAllowed(fine.matches&&!reduced.matches);
    update();fine.addEventListener('change',update);reduced.addEventListener('change',update);
    return()=>{fine.removeEventListener('change',update);reduced.removeEventListener('change',update);};
  },[]);
  const reset=()=>{const el=holder.current;if(!el)return;
    el.style.setProperty('--gi-tilt-x','0deg');el.style.setProperty('--gi-tilt-y','0deg');};
  const move=(event:PointerEvent<HTMLDivElement>)=>{
    if(!allowed||event.currentTarget.closest('[data-gi-motion="off"]'))return;
    const rect=event.currentTarget.getBoundingClientRect();if(!rect.width||!rect.height)return;
    const nx=Math.max(-1,Math.min(1,((event.clientX-rect.left)/rect.width-.5)*2));
    const ny=Math.max(-1,Math.min(1,((event.clientY-rect.top)/rect.height-.5)*2));
    event.currentTarget.style.setProperty('--gi-tilt-x',`${(-ny*7).toFixed(2)}deg`);
    event.currentTarget.style.setProperty('--gi-tilt-y',`${(nx*7).toFixed(2)}deg`);
  };
  return <div ref={holder} className="gi-og-dossier-tilt" onPointerMove={move} onPointerLeave={reset}>
    {children}
  </div>;
}
