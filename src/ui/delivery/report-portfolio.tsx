'use client';
/** Voluntary public abuse report. No identity, contact details or browsing history collected. */
import {useEffect,useRef,useState} from 'react';
import type {FormEvent} from 'react';
const reasons=[['impersonation','Impersonation'],['phishing','Phishing or credential theft'],
  ['malware','Malicious files or links'],['harassment','Harassment'],['other','Other safety concern']] as const;
export default function ReportPortfolio({endpoint,publicRoute,turnstileSiteKey}:{
  endpoint:string;publicRoute:string;turnstileSiteKey?:string}){
  const [open,setOpen]=useState(false),[reason,setReason]=useState<(typeof reasons)[number][0]>('impersonation');
  const [description,setDescription]=useState(''),[token,setToken]=useState('');
  const [status,setStatus]=useState<'ready'|'sending'|'sent'|'error'>('ready');
  const [message,setMessage]=useState('');const target=useRef<HTMLDivElement>(null),widget=useRef('');
  useEffect(()=>{
    if(!open||!turnstileSiteKey||!target.current)return;
    let disposed=false;
    const ready=()=>{if(disposed||!window.turnstile||!target.current||widget.current)return;
      widget.current=window.turnstile.render(target.current,{sitekey:turnstileSiteKey,action:'report',
        callback:(value:string)=>setToken(value),'expired-callback':()=>setToken(''),
        'error-callback':()=>setToken('')});};
    if(window.turnstile){ready();return()=>{disposed=true;};}
    const script=document.createElement('script');
    script.src='https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
    script.defer=true;script.async=true;script.onload=ready;document.head.append(script);
    return()=>{disposed=true;script.remove();};
  },[open,turnstileSiteKey]);
  useEffect(()=>()=>{if(widget.current)window.turnstile?.remove?.(widget.current);},[]);
  async function send(event:FormEvent){event.preventDefault();if(status==='sending'||status==='sent')return;
    if(turnstileSiteKey&&!token){setMessage('Complete the abuse-prevention check.');setStatus('error');return;}
    setStatus('sending');setMessage('');
    try{const res=await fetch(endpoint,{method:'POST',credentials:'omit',cache:'no-store',
      headers:{'Content-Type':'application/json'},body:JSON.stringify({reasonCode:reason,
        publicRoute,description:description||undefined,...(turnstileSiteKey?{turnstileToken:token}:{})})});
      if(!res.ok)throw new Error(res.status===429?'Reports are temporarily limited.':
        res.status===422?'Please review your description.':'Reporting is temporarily unavailable.');
      const data=await res.json() as {accepted?:boolean};if(!data.accepted)throw new Error('Reporting is unavailable.');
      setStatus('sent');setDescription('');setMessage('Report received for administrative review.');
    }catch(error){setStatus('error');setMessage(error instanceof Error?error.message:'Reporting is temporarily unavailable.');}
  }
  return <aside className="gi-public-report" aria-label="Portfolio safety report">
    <details onToggle={event=>setOpen((event.currentTarget as HTMLDetailsElement).open)}>
      <summary>Report this portfolio</summary>
      <p>Use this form to report impersonation, unsafe content or abuse. This is not a way to contact the owner.
        Avoid including personal information; reports are reviewed by platform administrators.</p>
      <form onSubmit={send}>
        <label>Reason <select value={reason} onChange={event=>setReason(event.target.value as typeof reason)}
          disabled={status==='sending'||status==='sent'}>{reasons.map(([value,label])=><option key={value} value={value}>{label}</option>)}</select></label>
        <label>Short explanation (optional) <textarea rows={3} maxLength={500} value={description}
          onChange={event=>setDescription(event.target.value)} disabled={status==='sending'||status==='sent'}/></label>
        {turnstileSiteKey?<div ref={target} aria-label="Report anti-abuse verification"/>:null}
        <button type="submit" disabled={status==='sending'||status==='sent'||(!!turnstileSiteKey&&!token)}>
          {status==='sending'?'Submitting…':'Send safety report'}</button>
        {message?<p role="status">{message}</p>:null}
      </form>
      <p><a href="/privacy">Privacy and data-use notice</a></p>
    </details>
  </aside>;
}
