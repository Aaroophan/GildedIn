'use client';
/** A voluntary text-only inbox submission. NOT a Gilden chat continuation.
 * No localStorage, chat/session import, identity autofill, or automatic submission. */
import type {FormEvent} from 'react';
import {useEffect,useRef,useState} from 'react';
type Fields={name:string;email:string;organization:string;subject:string;message:string;consentAcknowledged:boolean};
const blank:Fields={name:'',email:'',organization:'',subject:'',message:'',consentAcknowledged:false};
interface TurnstileAPI {render:(container:HTMLElement,options:Record<string,unknown>)=>string;
  reset?:(id:string)=>void;remove?:(id:string)=>void;}
declare global {interface Window {turnstile?:TurnstileAPI;}}
export default function ContactForm({endpoint,turnstileSiteKey}:{endpoint:string;turnstileSiteKey?:string}){
  const [fields,setFields]=useState<Fields>(blank),[open,setOpen]=useState(false);
  const [state,setState]=useState<'ready'|'sending'|'sent'|'error'>('ready');
  const [message,setMessage]=useState(''),[challengeToken,setChallengeToken]=useState('');
  const idempotency=useRef<string>(''),container=useRef<HTMLDivElement|null>(null),widgetId=useRef<string>('');
  useEffect(()=>{
    if(!open||!turnstileSiteKey||!container.current)return;
    let disposed=false;
    const add=()=>{if(disposed||!window.turnstile||!container.current||widgetId.current)return;
      widgetId.current=window.turnstile.render(container.current,{sitekey:turnstileSiteKey,action:'contact',
        callback:(token:string)=>setChallengeToken(token),'expired-callback':()=>setChallengeToken(''),
        'error-callback':()=>setChallengeToken('')});};
    if(window.turnstile){add();return()=>{disposed=true;};}
    const script=document.createElement('script');
    script.src='https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
    script.async=true;script.defer=true;script.onload=add;
    document.head.append(script);
    return()=>{disposed=true;script.remove();};
  },[open,turnstileSiteKey]);
  useEffect(()=>()=>{if(widgetId.current)window.turnstile?.remove?.(widgetId.current);},[]);
  const set=(key:keyof Fields,value:string|boolean)=>setFields(v=>({...v,[key]:value}));
  const send=async(e:FormEvent)=>{
    e.preventDefault();if(state==='sending'||state==='sent'||!fields.consentAcknowledged)return;
    if(turnstileSiteKey&&!challengeToken){setMessage('Complete the contact verification first.');return;}
    if(!idempotency.current)idempotency.current=crypto.randomUUID();
    setState('sending');setMessage('');
    try{
      const res=await fetch(endpoint,{method:'POST',cache:'no-store',credentials:'omit',
        headers:{'Content-Type':'application/json','Idempotency-Key':idempotency.current},
        body:JSON.stringify({name:fields.name,email:fields.email,organization:fields.organization||undefined,
          subject:fields.subject||undefined,message:fields.message,consentAcknowledged:true,
          ...(turnstileSiteKey?{turnstileToken:challengeToken}:{})})});
      if(!res.ok)throw new Error(res.status===429?'limit':res.status===422?'invalid':'failed');
      const data=await res.json() as {accepted?:boolean};if(!data.accepted)throw new Error('failed');
      setFields(blank);setState('sent');setMessage('Received in the portfolio owner’s GildedIn inbox. No email delivery was promised.');
      idempotency.current='';
    }catch(err){setState('error');setMessage(err instanceof Error&&err.message==='limit'?
      'The contact submission limit has been reached. Please retry later.':
      err instanceof Error&&err.message==='invalid'?'Please review the fields and consent acknowledgement.':
      'Delivery could not be confirmed. You can retry; the same submission key prevents duplicates.');}
  };
  return <section id="gi-contact" className="gi-public-directory gi-contact" aria-labelledby="gi-contact-title">
    <h2 id="gi-contact-title">Contact the portfolio owner</h2>
    <p className="gi-public-muted">Send a private text message to this portfolio’s GildedIn inbox. This form is separate from Gilden AI.</p>
    <details open={open} onToggle={e=>setOpen(e.currentTarget.open)}>
      <summary>Write a message</summary>
      <form onSubmit={e=>void send(e)} className="gi-contact-form">
        <label>Full name <input required maxLength={120} minLength={2} autoComplete="name" value={fields.name}
          onChange={e=>set('name',e.target.value)} disabled={state==='sending'||state==='sent'}/></label>
        <label>Email for a reply <input required type="email" maxLength={254} autoComplete="email" value={fields.email}
          onChange={e=>set('email',e.target.value)} disabled={state==='sending'||state==='sent'}/></label>
        <label>Organization (optional) <input maxLength={120} value={fields.organization}
          onChange={e=>set('organization',e.target.value)} disabled={state==='sending'||state==='sent'}/></label>
        <label>Subject (optional) <input maxLength={160} value={fields.subject}
          onChange={e=>set('subject',e.target.value)} disabled={state==='sending'||state==='sent'}/></label>
        <label>Message <textarea required minLength={5} maxLength={4000} rows={5} value={fields.message}
          onChange={e=>set('message',e.target.value)} disabled={state==='sending'||state==='sent'}/></label>
        <p>Only the owner can read this message. Contact data is kept for up to 30 days in the application,
          then becomes unavailable; background database cleanup can be delayed. No attachments or external emails.</p>
        <label className="gi-contact-check"><input type="checkbox" checked={fields.consentAcknowledged}
          onChange={e=>set('consentAcknowledged',e.target.checked)} disabled={state==='sending'||state==='sent'}/>
          I understand who receives this message and the 30-day retention period.</label>
        {turnstileSiteKey?<div ref={container} aria-label="Contact anti-abuse verification"/>:null}
        <button type="submit" disabled={state==='sending'||state==='sent'||!fields.consentAcknowledged||
          (!!turnstileSiteKey&&!challengeToken)}>{state==='sending'?'Submitting…':'Send to owner inbox'}</button>
        {message?<p role="status" className={state==='error'?'gi-contact-error':''}>{message}</p>:null}
      </form>
    </details>
  </section>;
}
