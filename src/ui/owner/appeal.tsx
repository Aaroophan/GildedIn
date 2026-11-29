'use client';
/** Owner appeal is an auditable report, never a self-service suspension bypass. */
import {useState} from 'react';
import {ownerRequest} from './request.ts';
export default function OwnerAppeal({portfolioId}:{portfolioId:string}){
  const [description,setDescription]=useState(''),[status,setStatus]=useState(''),[busy,setBusy]=useState(false);
  async function send(){if(busy)return;setBusy(true);setStatus('');try{
      const result=await ownerRequest<{accepted:boolean;alreadyPending:boolean}>(
        `/api/v1/portfolios/${portfolioId}/appeals`,'POST',{reasonCode:'review_requested',description});
      if(!result.accepted)throw new Error('No appeal was acknowledged.');
      setStatus(result.alreadyPending?'Your appeal is still pending review.':'Appeal submitted for administrator review.');
    }catch(e){setStatus(e instanceof Error?e.message:'Appeal unavailable.');}finally{setBusy(false);}}
  return <section className="gi-owner-panel"><h2>Request a review</h2>
    <p>Submitting an appeal does not remove moderation. An administrator must separately review and lift restrictions.</p>
    <label>Why should this suspension be reviewed? <textarea required minLength={12} maxLength={500}
      rows={5} value={description} onChange={e=>setDescription(e.target.value)}/></label>
    <button type="button" disabled={busy||description.trim().length<12} onClick={()=>void send()}>
      {busy?'Submitting…':'Submit an appeal'}</button><p role="status">{status}</p>
  </section>;
}
