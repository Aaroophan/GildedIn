'use client';
/** Private owner-only inbox. Render raw message content as React text, never HTML. */
import {useCallback,useEffect,useState} from 'react';
import {ownerRequest} from './request.ts';
import EngagementSettings from './engagement-settings.tsx';
interface Summary{messageId:string;receivedAt:string;expiresAt:string;status:string;name:string;subject:string;}
interface Detail{messageId:string;receivedAt:string;expiresAt:string;status:string;
  sender:{name:string;email:string;organization?:string};subject:string;body:string;}
interface List{items:Summary[];nextCursor:string|null;retentionDays:number;}
export default function OwnerInbox({portfolioId}:{portfolioId:string}){
  const endpoint=`/api/v1/portfolios/${portfolioId}/inbox`;
  const [items,setItems]=useState<Summary[]>([]),[cursor,setCursor]=useState<string|null>(null);
  const [selected,setSelected]=useState<Detail|null>(null),[message,setMessage]=useState('');
  const [busy,setBusy]=useState(false);
  const load=useCallback(async(cursorValue:string|null=null)=>{
    setBusy(true);try{const r=await fetch(`${endpoint}?limit=20${cursorValue?`&cursor=${encodeURIComponent(cursorValue)}`:''}`,
      {cache:'no-store',credentials:'same-origin'});if(!r.ok)throw new Error();
      const data=await r.json() as List;setItems(cursorValue?[...items,...data.items]:data.items);
      setCursor(data.nextCursor);setMessage('');
    }catch{setMessage('Inbox is unavailable. Messages were not loaded.');}finally{setBusy(false);}
  },[endpoint,items]);
  useEffect(()=>{void load(null);/* initial only; pagination uses explicit actions */},[endpoint]);
  const read=async(id:string)=>{setBusy(true);try{const r=await fetch(`${endpoint}/${id}`,{cache:'no-store',credentials:'same-origin'});
    if(!r.ok)throw new Error();setSelected(await r.json() as Detail);setMessage('');
  }catch{setMessage('That message is unavailable or expired.');setSelected(null);}finally{setBusy(false);}};
  const mark=async()=>{if(!selected||busy)return;setBusy(true);try{
    const next=await ownerRequest<Detail>(`${endpoint}/${selected.messageId}`,'PATCH',{status:'read'});
    setSelected(next);setItems(items.map(x=>x.messageId===next.messageId?{...x,status:'read'}:x));
  }catch{setMessage('Could not mark the message as read.');}finally{setBusy(false);}};
  const remove=async()=>{if(!selected||busy||!window.confirm('Permanently delete this message from GildedIn?'))return;
    setBusy(true);try{await ownerRequest(`${endpoint}/${selected.messageId}`,'DELETE',{});
      setItems(items.filter(x=>x.messageId!==selected.messageId));setSelected(null);setMessage('Message deleted.');
    }catch{setMessage('Could not confirm deletion. Reload the inbox.');}finally{setBusy(false);}};
  return <><EngagementSettings portfolioId={portfolioId}/>
    <section className="gi-owner-panel" aria-labelledby="gi-inbox-title">
      <h2 id="gi-inbox-title">Received messages</h2>
      <p>Owner-only, text-only. Messages expire after 30 days regardless of read state. Export any selected message you wish to keep outside the application.</p>
      <button type="button" disabled={busy} onClick={()=>{setSelected(null);void load(null);}}>Refresh inbox</button>
      {items.length?<ul className="gi-inbox-list">{items.map(item=><li key={item.messageId}>
        <button type="button" disabled={busy} onClick={()=>void read(item.messageId)}>
          <strong>{item.name}</strong> — {item.subject||'(No subject)'} <span>{item.status==='new'?'New · ':''}{new Date(item.receivedAt).toLocaleDateString()}</span>
        </button><small>Expires: {new Date(item.expiresAt).toLocaleDateString()}</small>
      </li>)}</ul>:<p>No unexpired contact messages are currently available.</p>}
      {cursor?<button type="button" disabled={busy} onClick={()=>void load(cursor)}>Load more</button>:null}
      {selected?<article className="gi-inbox-detail"><h3>Private contact message</h3>
        <dl><dt>From</dt><dd>{selected.sender.name}</dd><dt>Email for a reply</dt><dd>{selected.sender.email}</dd>
          {selected.sender.organization?<><dt>Organization</dt><dd>{selected.sender.organization}</dd></>:null}
          <dt>Subject</dt><dd>{selected.subject||'(None)'}</dd>
          <dt>Expires</dt><dd>{new Date(selected.expiresAt).toLocaleDateString()}</dd></dl>
        <p className="gi-inbox-body">{selected.body}</p>
        <button type="button" disabled={busy||selected.status!=='new'} onClick={()=>void mark()}>Mark as read</button>{' '}
        <a href={`${endpoint}/${selected.messageId}/export`} download>Export selected message</a>{' '}
        <button type="button" disabled={busy} onClick={()=>void remove()}>Delete permanently</button>
      </article>:null}
      {message?<p role="status">{message}</p>:null}
    </section>
  </>;
}
