'use client';
/** Optional accessible portfolio assistant. All conversation history stays in React memory.
 * No localStorage, analytics, HTML interpolation, iframe or automatic outbound requests. */
import {useCallback,useEffect,useRef,useState} from 'react';
import type {GildenSettings} from '../../domain/gilden/knowledge.ts';
type Citation={sourceId:string;label:string;url:string};
type Message={role:'user'|'assistant';content:string;citations?:Citation[];interrupted?:boolean};
interface Props {settings:GildenSettings;chatPath:string;sessionPath:string;}
const safeCitation=(link:string)=>/^\/[a-z0-9-]{3,30}(?:\/(?:projects\/[a-z0-9-]{3,30})?)?(?:#[a-zA-Z0-9_-]{2,80})?$/.test(link);
export default function GildenWidget({settings,chatPath,sessionPath}:Props){
  const [open,setOpen]=useState(false),[messages,setMessages]=useState<Message[]>([]);
  const [question,setQuestion]=useState(''),[busy,setBusy]=useState(false),[notice,setNotice]=useState('');
  const trigger=useRef<HTMLButtonElement|null>(null),dialog=useRef<HTMLDialogElement|null>(null);
  const field=useRef<HTMLTextAreaElement|null>(null),abort=useRef<AbortController|null>(null);
  const end=useRef<HTMLDivElement|null>(null);
  useEffect(()=>{const node=dialog.current;if(!node)return;
    if(open&&!node.open){node.showModal();field.current?.focus();}
    if(!open&&node.open)node.close();
  },[open]);
  useEffect(()=>{if(open)end.current?.scrollIntoView({block:'nearest',behavior:'instant'});},[messages,open]);
  const close=useCallback(()=>{abort.current?.abort();setOpen(false);trigger.current?.focus();},[]);
  useEffect(()=>()=>abort.current?.abort(),[]);
  const append=(text:string)=>setMessages(old=>{const next=[...old];const last=next.at(-1);
    if(last?.role==='assistant')next[next.length-1]={...last,content:last.content+text};return next;});
  const send=async(value=question)=>{
    const message=value.trim();if(!message||message.length>500||busy)return;
    const history=messages.slice(-4).map(m=>({role:m.role,content:m.content.slice(0,300)}));
    setBusy(true);setNotice('');setQuestion('');
    setMessages(prev=>[...prev,{role:'user',content:message},{role:'assistant',content:''}]);
    const controller=new AbortController();abort.current=controller;
    try{
      const session=await fetch(sessionPath,{method:'GET',credentials:'same-origin',cache:'no-store',
        signal:controller.signal});
      if(!session.ok)throw new Error(session.status===429?'limit':'unavailable');
      const reply=await fetch(chatPath,{method:'POST',cache:'no-store',credentials:'same-origin',
        headers:{'Content-Type':'application/json','Accept':'text/event-stream'},
        body:JSON.stringify({message,conversation:history}),signal:controller.signal});
      if(!reply.ok)throw new Error(reply.status===429?'limit':reply.status===401?'session':'unavailable');
      if(!reply.body)throw new Error('interrupted');
      const reader=reply.body.getReader();const decoder=new TextDecoder();let buffer='',ended=false;
      while(true){const {value,done}=await reader.read();if(done)break;
        buffer+=decoder.decode(value,{stream:true});if(buffer.length>16000)throw new Error('malformed');
        let boundary=buffer.indexOf('\n\n');while(boundary>=0){
          const packet=buffer.slice(0,boundary);buffer=buffer.slice(boundary+2);
          const name=/^event: ([a-z]+)$/m.exec(packet)?.[1];const data=/^data: (.+)$/m.exec(packet)?.[1];
          if(!name||!data)throw new Error('malformed');
          let object:Record<string,unknown>;try{object=JSON.parse(data) as Record<string,unknown>;}catch{throw new Error('malformed');}
          if(name==='delta'){if(typeof object.text!=='string'||object.text.length>100)throw new Error('malformed');append(object.text);}
          else if(name==='citations'){
            const sources=Array.isArray(object.sources)?object.sources:[];
            const citations=sources.slice(0,6).filter(x=>x&&typeof x==='object'&&
              typeof x.sourceId==='string'&&typeof x.label==='string'&&typeof x.url==='string'&&safeCitation(x.url)) as Citation[];
            setMessages(old=>old.map((m,i)=>i===old.length-1&&m.role==='assistant'?{...m,citations}:m));
          }else if(name==='error'){throw new Error('interrupted');}
          else if(name==='done'){ended=true;}
          boundary=buffer.indexOf('\n\n');
        }
      }
      if(!ended)throw new Error('interrupted');
    }catch(error){const reason=controller.signal.aborted?'Canceled':
      error instanceof Error&&error.message==='limit'?'Daily or portfolio allowance reached.':
      'Gilden is unavailable or the response was interrupted.';
      setMessages(old=>old.map((m,i)=>i===old.length-1&&m.role==='assistant'?{
        ...m,content:m.content||reason,interrupted:true}:m));setNotice(reason);
    }finally{abort.current=null;setBusy(false);field.current?.focus();}
  };
  return <div className="gi-gilden-island" data-placement={settings.placement} data-theme={settings.theme}>
    <button ref={trigger} type="button" className="gi-gilden-trigger" aria-haspopup="dialog"
      aria-expanded={open} onClick={()=>setOpen(true)}>Ask {settings.name} <span aria-hidden="true">✦</span></button>
    <dialog ref={dialog} className="gi-gilden-dialog" aria-labelledby="gi-gilden-title"
      onClose={()=>{setOpen(false);trigger.current?.focus();}}>
      <header><div><p className="gi-eyebrow">AI portfolio guide · Optional</p>
        <h2 id="gi-gilden-title">{settings.name}</h2></div>
        <button type="button" onClick={close} aria-label="Close Gilden assistant">Close</button></header>
      <div className="gi-gilden-scroll" role="log" aria-live="polite" aria-relevant="additions text">
        <p className="gi-gilden-greeting">{settings.greeting}</p>
        <p className="gi-gilden-disclosure">AI-generated answers may be inaccurate. Your question, up to four recent chat messages and only the owner's selected published facts are sent to an external AI provider. Do not enter personal or sensitive details. Conversations are not saved by GildedIn.</p>
        {settings.suggestedQuestions.length>0&&messages.length===0?<div className="gi-gilden-suggestions">
          {settings.suggestedQuestions.map(q=><button key={q} type="button" onClick={()=>void send(q)} disabled={busy}>{q}</button>)}
        </div>:null}
        <ol>{messages.map((m,i)=><li key={i} data-role={m.role}>
          <strong>{m.role==='assistant'?settings.name:'You'}</strong>
          <p>{m.content||'Preparing a sourced response…'}</p>
          {m.citations?.length?<nav aria-label="Published sources"><ul>{m.citations.map(c=><li key={c.sourceId}>
            <a href={c.url}>{c.label}</a></li>)}</ul></nav>:null}
          {m.interrupted?<p className="gi-gilden-error">Interrupted · No more text will arrive.</p>:null}
        </li>)}</ol><div ref={end}/>
      </div>
      <form onSubmit={e=>{e.preventDefault();void send();}} className="gi-gilden-entry">
        <label htmlFor="gi-gilden-question">Ask a question about this portfolio</label>
        <textarea ref={field} id="gi-gilden-question" rows={2} maxLength={500} value={question}
          onChange={e=>setQuestion(e.target.value)} placeholder="What projects has this person published?"/>
        <div className="gi-gilden-actions">
          <button type="submit" disabled={busy||!question.trim()}>Ask</button>
          <button type="button" disabled={!busy} onClick={()=>abort.current?.abort()}>Cancel response</button>
          <button type="button" disabled={busy||!messages.length} onClick={()=>{setMessages([]);setNotice('Conversation cleared locally.');}}>Clear chat</button>
        </div>
      </form>
      {notice?<p role="status" className="gi-gilden-error">{notice}</p>:null}
    </dialog>
  </div>;
}
