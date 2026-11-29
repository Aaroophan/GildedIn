'use client';
/** Optional aggregate signals only. No tracking cookies, local storage, fingerprint,
 * raw visitor identifiers or outgoing third-party analytics. */
import {useEffect} from 'react';
interface Props{endpoint:string;releaseId:string;projectSlugs:{slug:string;contentId:string}[];approvedExternal:string[];}
export default function InteractionTracker({endpoint,releaseId,projectSlugs,approvedExternal}:Props){
  useEffect(()=>{
    if(navigator.doNotTrack==='1'||(navigator as Navigator&{globalPrivacyControl?:boolean}).globalPrivacyControl)return;
    const projects=new Map(projectSlugs.map(i=>[i.slug,i.contentId]));
    const urls=new Set(approvedExternal);
    const dispatch=(event:unknown)=>{try{void fetch(endpoint,{method:'POST',cache:'no-store',credentials:'omit',
      keepalive:true,headers:{'Content-Type':'application/json'},body:JSON.stringify({...event as object,releaseId})
    }).catch(()=>{});}catch{/* analytics never blocks navigation */}};
    dispatch({event:'page_view'});
    const onClick=(e:MouseEvent)=>{
      const target=e.target;if(!(target instanceof Element))return;
      const a=target.closest('a[href]');if(!(a instanceof HTMLAnchorElement))return;
      let url:URL;try{url=new URL(a.href,window.location.href);}catch{return;}
      if(url.origin!==window.location.origin){
        if(urls.has(url.href))dispatch({event:'outbound_link_click',target:{kind:'link',url:url.href}});
        return;
      }
      const parts=url.pathname.split('/').filter(Boolean),slug=parts[parts.length-1];
      if(parts.length>=2&&parts[parts.length-2]==='projects'&&projects.has(slug))
        dispatch({event:'project_open',target:{kind:'project',contentId:projects.get(slug)}});
    };
    document.addEventListener('click',onClick,{capture:true});
    return()=>document.removeEventListener('click',onClick,{capture:true});
  },[endpoint,releaseId,projectSlugs,approvedExternal]);
  return null;
}
