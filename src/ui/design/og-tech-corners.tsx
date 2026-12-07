'use client';
/** Direct geometry/animation port of Original GildedIn's TechCorners (2026).
 * Four independently changing L-shaped blue strokes; their dimensions use the
 * original quarter-rem scale. No framework motion dependency or pointer capture.
 * Decorative only, with a static SSR and reduced-motion fallback.
 */
import {useEffect,useRef,useState} from 'react';
import type {CSSProperties} from 'react';

export type OgCornerRadius='none'|'sm'|'md'|'lg'|'xl'|'full';
export interface OgCornerProps {
  padding?:number;width?:number;height?:number;radius?:OgCornerRadius;
  intensity?:'off'|'subtle'|'standard';className?:string;
}
const RADII:Record<OgCornerRadius,string>={none:'0',sm:'.125rem',md:'.375rem',lg:'.5rem',xl:'.75rem',full:'9999px'};
const INITIAL=[{w:10,h:10},{w:10,h:10},{w:10,h:10},{w:10,h:10}];
export function OGTechCorners({padding=2,width=10,height=10,radius='lg',intensity='standard',className=''}:OgCornerProps){
  const [dims,setDims]=useState(INITIAL);
  const holder=useRef<HTMLSpanElement>(null);
  useEffect(()=>{
    if(intensity==='off'||width<=0||height<=0)return;
    const el=holder.current;if(!el)return;
    const reduced=window.matchMedia('(prefers-reduced-motion: reduce)');
    const isOnscreen=()=>el.isConnected&&el.getClientRects().length>0&&
      !el.closest('[data-gi-motion="off"]');
    let timer:ReturnType<typeof setTimeout>|undefined;
    let visible=true;
    const next=()=>{
      if(!document.hidden&&!reduced.matches&&visible&&isOnscreen()){
        setDims(Array.from({length:4},()=>({w:1+Math.floor(Math.random()*width*2),
          h:1+Math.floor(Math.random()*height*2)})));
      }
      timer=setTimeout(next,intensity==='subtle'?1700:700+Math.random()*600);
    };
    const observer=typeof IntersectionObserver==='function'?new IntersectionObserver(entries=>{
      visible=entries.some(entry=>entry.isIntersecting);
    }):null;
    observer?.observe(el);timer=setTimeout(next,1000);
    return()=>{if(timer)clearTimeout(timer);observer?.disconnect();};
  },[width,height,intensity]);
  const offset=`-${padding*.25}rem`;
  const corners:[CSSProperties,CSSProperties,CSSProperties,CSSProperties]=[
    {top:offset,left:offset,borderTopLeftRadius:RADII[radius]},
    {top:offset,right:offset,borderTopRightRadius:RADII[radius]},
    {bottom:offset,left:offset,borderBottomLeftRadius:RADII[radius]},
    {bottom:offset,right:offset,borderBottomRightRadius:RADII[radius]}
  ];
  return <span aria-hidden="true" ref={holder} className={`gi-corners gi-corners-og ${className}`.trim()}
    data-og-corners={intensity}>
    {corners.map((style,index)=><i key={index} style={{...style,width:`${dims[index].w*.25}rem`,
      height:`${dims[index].h*.25}rem`}}/>)}
  </span>;
}
