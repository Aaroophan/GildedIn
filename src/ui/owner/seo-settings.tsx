'use client';
/** Owner-only draft SEO preferences. No search or indexing state is activated until Publish. */
import {useCallback,useEffect,useState} from 'react';
import {ownerRequest,OwnerRequestError} from './request.ts';
interface Seo {indexingEnabled:boolean;title?:string;description?:string;publicStatsMetrics?:('page_view'|'project_click'|'outbound_click')[];directoryTags?:string[];}
interface ResponsePayload{revision:number;seo:Seo;status?:string;}
export default function SeoSettings({portfolioId}:{portfolioId:string}){
  const [saved,setSaved]=useState<ResponsePayload|null>(null);
  const [seo,setSeo]=useState<Seo>({indexingEnabled:false});
  const [state,setState]=useState<'loading'|'ready'|'saving'|'error'|'conflict'>('loading');
  const [message,setMessage]=useState('');
  const endpoint=`/api/v1/portfolios/${portfolioId}/draft/seo`;
  const reload=useCallback(async()=>{
    setState('loading');try{
      const res=await fetch(endpoint,{cache:'no-store',credentials:'same-origin'});
      if(!res.ok)throw new OwnerRequestError(res.status);
      const body=await res.json() as ResponsePayload;
      setSaved(body);setSeo(body.seo);setState('ready');setMessage('');
    }catch{setState('error');setMessage('Could not load the current draft SEO settings.');}
  },[endpoint]);
  useEffect(()=>{void reload();},[reload]);
  const save=async()=>{
    if(!saved||state==='saving')return;
    setState('saving');setMessage('');
    try{
      const body=await ownerRequest<ResponsePayload>(endpoint,'PUT',seo,{
        'If-Match':`"rev-${saved.revision}"`,
        'X-Client-Mutation-Id':crypto.randomUUID()});
      setSaved(body);setSeo(body.seo);setState('ready');
      setMessage('Saved to your private draft. Publish again to update the public site.');
    }catch(e){setState(e instanceof OwnerRequestError&&e.status===409?'conflict':'error');
      setMessage(e instanceof OwnerRequestError&&e.status===409?
        'Another edit changed this draft. Reload before trying again.':
        'SEO settings were not saved. Please retry after checking your session.');}
  };
  return <section className="gi-owner-panel" aria-labelledby="seo-settings-title">
    <h2 id="seo-settings-title">Search visibility &amp; metadata</h2>
    <p>These values are private draft settings until you explicitly publish. Unlisted portfolios are always excluded from search-engine indexing, regardless of this preference.</p>
    <fieldset disabled={state==='loading'||state==='saving'||!saved} className="gi-seo-fields">
      <label><input type="checkbox" checked={seo.indexingEnabled}
        onChange={e=>setSeo(s=>({...s,indexingEnabled:e.target.checked}))}/>
        Allow search engines to index this portfolio when publicly visible</label>
      <label htmlFor="gi-seo-title">Search result title (optional, maximum 160 characters)</label>
      <input id="gi-seo-title" maxLength={160} value={seo.title??''}
        onChange={e=>setSeo(s=>({...s,title:e.target.value}))} placeholder="Defaults to your published name and professional label"/>
      <label htmlFor="gi-directory-tags">Directory tags (optional, up to 8; comma-separated)</label>
      <input id="gi-directory-tags" maxLength={240} value={(seo.directoryTags??[]).join(', ')}
        onChange={e=>setSeo(s=>({...s,directoryTags:e.target.value.split(',').map(x=>x.trim().toLowerCase()).filter(Boolean)}))}
        placeholder="typescript, design systems"/>
      <label htmlFor="gi-seo-description">Search description (optional, maximum 300 characters)</label>
      <textarea id="gi-seo-description" maxLength={300} rows={3} value={seo.description??''}
        onChange={e=>setSeo(s=>({...s,description:e.target.value}))}
        placeholder="Defaults to your published introduction"/>
    </fieldset>
    <div className="gi-seo-actions"><button type="button" onClick={()=>void save()}
      disabled={state==='loading'||state==='saving'||!saved}>{state==='saving'?'Saving…':'Save SEO draft settings'}</button>
      <button type="button" onClick={()=>void reload()} disabled={state==='saving'}>Reload latest</button></div>
    {message?<p role="status">{message}</p>:null}
    {state==='loading'?<p role="status">Loading your private SEO draft…</p>:null}
    {state==='conflict'?<p>Unsaved local changes have not been applied to the server.</p>:null}
  </section>;
}
