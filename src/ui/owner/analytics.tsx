'use client';
/** Approximate UTC day aggregates; no session replay or visitor profiling. */
import {useCallback,useEffect,useState} from 'react';
import {ownerRequest} from './request.ts';
import EngagementSettings from './engagement-settings.tsx';
interface Counts{days:number;from:string;to:string;approximate:boolean;
  totals:Record<string,number>;daily:{day:string;page_view:number;project_click:number;outbound_click:number}[];}
interface Seo {indexingEnabled:boolean;title?:string;description?:string;
  directoryTags?:string[];publicStatsMetrics?:('page_view'|'project_click'|'outbound_click')[];}
interface SeoResponse {revision:number;seo:Seo;}
const metrics=[['page_view','Recorded page views'],['project_click','Project opens'],
  ['outbound_click','Outbound link activations']] as const;
export default function OwnerAnalytics({portfolioId}:{portfolioId:string}){
  const [counts,setCounts]=useState<Counts|null>(null),[seo,setSeo]=useState<SeoResponse|null>(null);
  const [selected,setSelected]=useState<Seo['publicStatsMetrics']>([]),[days,setDays]=useState('30');
  const [message,setMessage]=useState(''),[busy,setBusy]=useState(false);
  const seoEndpoint=`/api/v1/portfolios/${portfolioId}/draft/seo`;
  const reload=useCallback(async(range='30')=>{setBusy(true);setMessage('');try{
    const [data,preferences]=await Promise.all([
      fetch(`/api/v1/portfolios/${portfolioId}/analytics?days=${range}`,{credentials:'same-origin',cache:'no-store'}),
      fetch(seoEndpoint,{credentials:'same-origin',cache:'no-store'})]);
    if(!data.ok||!preferences.ok)throw new Error();
    const a=await data.json() as Counts,b=await preferences.json() as SeoResponse;
    setCounts(a);setSeo(b);setSelected(b.seo.publicStatsMetrics??[]);
  }catch{setMessage('Analytics or draft selection is temporarily unavailable. No numbers have been invented.');
    setCounts(null);}finally{setBusy(false);}},[portfolioId,seoEndpoint]);
  useEffect(()=>{void reload('30');},[reload]);
  const save=async()=>{if(!seo||busy)return;setBusy(true);setMessage('');try{
    const response=await ownerRequest<SeoResponse>(seoEndpoint,'PUT',{
      ...seo.seo,publicStatsMetrics:selected??[]},{'If-Match':`"rev-${seo.revision}"`,
      'X-Client-Mutation-Id':crypto.randomUUID()});
    setSeo(response);setMessage('Draft statistics selection saved. Explicit Publish is still required, as well as the live opt-in above.');
  }catch{setMessage('Selection not saved. The draft may have changed in another editor; reload first.');}
  finally{setBusy(false);}};
  return <><EngagementSettings portfolioId={portfolioId}/>
    <section className="gi-owner-panel" aria-labelledby="gi-analytics-title"><h2 id="gi-analytics-title">Approximate activity</h2>
      <p>Only aggregate recorded events are shown; not unique visitors. Bots, privacy settings and network failures affect counts.
        Day buckets use UTC. No third-party analytics, contact bodies or chat transcripts.</p>
      <label>Reporting period <select value={days} onChange={e=>{setDays(e.target.value);void reload(e.target.value);}}>
        <option value="7">Last 7 UTC days</option><option value="30">Last 30 UTC days</option>
        <option value="90">Last 90 UTC days</option></select></label>
      {counts?<><dl className="gi-analytics-totals">{metrics.map(([key,label])=><div key={key}><dt>{label}</dt>
        <dd>{counts.totals[key]??0}</dd></div>)}</dl>
        {counts.daily.length?<table className="gi-analytics-table"><caption>Daily recorded counts, {counts.from} to {counts.to}</caption>
          <thead><tr><th scope="col">UTC date</th>{metrics.map(([key,label])=><th key={key} scope="col">{label}</th>)}</tr></thead>
          <tbody>{counts.daily.map(r=><tr key={r.day}><th scope="row">{r.day}</th>
            {metrics.map(([k])=><td key={k}>{r[k]}</td>)}</tr>)}</tbody></table>:
          <p>Not enough activity to show a trend.</p>}</>:!busy?<p>Aggregate counts are unavailable.</p>:<p>Loading recorded aggregates…</p>}
    </section>
    <section className="gi-owner-panel" aria-labelledby="gi-public-stats-title"><h2 id="gi-public-stats-title">Publish selected aggregate statistics</h2>
      <p>Choose broad metrics for your next release. Public figures below 20 recorded events are suppressed.
        Selecting metrics does not enable public display; use the separate live policy switch above and Publish.</p>
      <fieldset disabled={busy||!seo}>{metrics.map(([key,label])=><label key={key} className="gi-stats-check">
        <input type="checkbox" checked={selected?.includes(key)??false} onChange={e=>setSelected(prev=>e.target.checked?
          [...(prev??[]),key]:prev?.filter(x=>x!==key)??[])}/>{label}</label>)}</fieldset>
      <button type="button" disabled={busy||!seo} onClick={()=>void save()}>Save public statistics draft</button>{' '}
      <button type="button" disabled={busy} onClick={()=>void reload(days)}>Reload latest data</button>
      {message?<p role="status">{message}</p>:null}
    </section>
  </>;
}
