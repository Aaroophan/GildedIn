'use client';
/** Live policy controls: changing a checkbox never silently publishes a new draft. */
import {useCallback,useEffect,useState} from 'react';
import {ownerRequest,OwnerRequestError} from './request.ts';
interface Controls{contactEnabled:boolean;directoryEnabled:boolean;publicStatisticsEnabled:boolean;
  portfolioId:string;securityVersion:number;activeReleaseId:string|null;}
export default function EngagementSettings({portfolioId}:{portfolioId:string}){
  const endpoint=`/api/v1/portfolios/${portfolioId}/engagement`;
  const [current,setCurrent]=useState<Controls|null>(null),[draft,setDraft]=useState<Controls|null>(null);
  const [busy,setBusy]=useState(false),[message,setMessage]=useState('');
  const reload=useCallback(async()=>{setMessage('');try{const res=await fetch(endpoint,{cache:'no-store',credentials:'same-origin'});
    if(!res.ok)throw new Error();const state=await res.json() as Controls;setCurrent(state);setDraft(state);
  }catch{setMessage('Live contact, directory and statistics controls are unavailable.');}},[endpoint]);
  useEffect(()=>{void reload();},[reload]);
  const save=async()=>{if(!draft||!current||busy)return;setBusy(true);setMessage('');
    try{const res=await ownerRequest<Controls>(endpoint,'PUT',{
      contactEnabled:draft.contactEnabled,directoryEnabled:draft.directoryEnabled,
      publicStatisticsEnabled:draft.publicStatisticsEnabled},{'If-Match':`"${current.securityVersion}"`});
      setCurrent(res);setDraft({...draft,...res});setMessage('Saved. Live eligibility is checked immediately on public requests.');
    }catch(e){setMessage(e instanceof OwnerRequestError&&e.status===409?'The policy changed. Reload and retry.':
      'Could not save. No change is confirmed.');}finally{setBusy(false);}};
  return <section className="gi-owner-panel" aria-labelledby="gi-privacy-controls-title">
    <h2 id="gi-privacy-controls-title">Live contact &amp; discovery controls</h2>
    <p>All three start off. Changing them does not edit a historical published release.
      Directory visibility also requires a published, indexable portfolio; public statistics also require a published selection of metrics.</p>
    {draft?<fieldset disabled={busy} className="gi-engagement-fields">
      <label><input type="checkbox" checked={draft.contactEnabled}
        onChange={e=>setDraft(v=>v?{...v,contactEnabled:e.target.checked}:v)}/> Allow visitors to submit separate, consent-based messages</label>
      <label><input type="checkbox" checked={draft.directoryEnabled}
        onChange={e=>setDraft(v=>v?{...v,directoryEnabled:e.target.checked}:v)}/> Include in GildedIn's searchable public directory (only if indexing is published)</label>
      <label><input type="checkbox" checked={draft.publicStatisticsEnabled}
        onChange={e=>setDraft(v=>v?{...v,publicStatisticsEnabled:e.target.checked}:v)}/> Allow explicitly published aggregate statistics to appear on the portfolio</label>
    </fieldset>:<p>Loading the current live policy…</p>}
    <button type="button" disabled={!draft||busy} onClick={()=>void save()}>{busy?'Saving…':'Save live controls'}</button>{' '}
    <button type="button" disabled={busy} onClick={()=>void reload()}>Reload</button>
    {message?<p role="status">{message}</p>:null}
  </section>;
}
