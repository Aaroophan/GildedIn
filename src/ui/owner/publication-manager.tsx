'use client';
/** Issue 13: all buttons are projections of server-owned state. No client-side publish authority. */
import {useCallback,useEffect,useRef,useState} from 'react';
import {OwnerRequestError,ownerRequest} from './request.ts';
interface Issue {path:string;code:string;message:string;repair:string;severity:'blocker'|'warning';}
interface Report {valid:boolean;revision:number;canonicalPayloadBytes:number;limitBytes:number;
  blockers:Issue[];warnings:Issue[];routes:string[];mediaRefs:string[];}
interface Status {operationId:string;portfolioId:string;draftRevision:number;publicationState:string;
  releaseId:string|null;releaseSequence:number|null;activeReleaseId:string|null;publicUrl:string;
  statusUrl:string;retryAllowed:boolean;aiKnowledgeStatus:string;errorCode?:string;}
interface Entry {releaseId:string;sequence:number;createdAt:string;draftRevision:number;active:boolean;
  mediaUnavailable:boolean;mediaCount:number;}
interface ApiProblem {code?:string;issues?:Issue[];detail?:string;}
const stamp=(date:string)=>{const d=new Date(date);return Number.isNaN(d.getTime())?'Unknown date':d.toLocaleString();};
const readable=(n:number)=>`${new Intl.NumberFormat(undefined).format(n)} / 102,400 UTF-8 bytes`;
const explain=(code?:string)=>code==='PUBLISH_REVISION_CONFLICT'||code==='PUBLISH_CONFLICT'?
  'This saved draft or active release changed. Refresh the source state and inspect it before retrying.':
  code==='PUBLISH_NO_CHANGE'?'Nothing publicly visible changed. Your currently active release remains unchanged.':
  code==='PUBLISH_MEDIA_UNAVAILABLE'?'One or more media references are not verified and publicly approved.':
  code==='PUBLISH_BUSY'?'Another publication is being prepared. Inspect its status before starting another.':
  code==='PUBLISH_RATE_LIMIT'?'Too many recent publication attempts. Check existing operations first.':
  code==='PUBLISH_VALIDATION'?'Fix the listed blockers in the editor, then validate the saved revision again.':
  'The server did not acknowledge this action. Check the status before repeating it; an earlier publication may already be active.';
async function csrf():Promise<string>{
  const response=await fetch('/api/v1/accounts/me/csrf',{cache:'no-store',credentials:'same-origin'});
  if(!response.ok)throw new OwnerRequestError(response.status);
  const body=await response.json() as {csrfToken?:string};
  if(typeof body.csrfToken!=='string')throw new OwnerRequestError(503);
  return body.csrfToken;
}
async function postReport(path:string):Promise<Report>{
  const proof=await csrf();const response=await fetch(path,{method:'POST',cache:'no-store',credentials:'same-origin',
    headers:{'Content-Type':'application/json','X-CSRF-Token':proof},body:'{}'});
  const result=await response.json() as Report&ApiProblem;
  if(response.status===422&&typeof result.valid==='boolean')return result;
  if(!response.ok)throw new OwnerRequestError(response.status,result.code);
  return result;
}
async function ownerGet<T>(url:string):Promise<T>{
  const response=await fetch(url,{cache:'no-store',credentials:'same-origin'});
  if(!response.ok){let code='';try{const raw=await response.json() as ApiProblem;code=raw.code??'';}catch{}
    throw new OwnerRequestError(response.status,code);}
  return await response.json() as T;
}
export default function PublicationManager({portfolioId,accountId,initialDraftRevision,
  initialActiveReleaseId,canonicalUrl}:{portfolioId:string;accountId:string;initialDraftRevision:number|null;
  initialActiveReleaseId:string|null;canonicalUrl:string}){
  const base=`/api/v1/portfolios/${portfolioId}`;
  const scopedKey=`gi-publication:operation:${accountId}:${portfolioId}`;
  const scopedIntent=`gi-publication:intent:${accountId}:${portfolioId}`;
  const mounted=useRef(true);
  const [revision,setRevision]=useState<number|null>(initialDraftRevision);
  const [active,setActive]=useState<string|null>(initialActiveReleaseId);
  const [report,setReport]=useState<Report|null>(null);
  const [status,setStatus]=useState<Status|null>(null);
  const [history,setHistory]=useState<Entry[]>([]);
  const [busy,setBusy]=useState(false),[loading,setLoading]=useState(true);
  const [confirmPublish,setConfirmPublish]=useState(false);
  const [restoreChoice,setRestoreChoice]=useState<string|null>(null);
  const [restoreWord,setRestoreWord]=useState('');
  const [notice,setNotice]=useState('Publication remains unchanged until the server acknowledges activation.');
  const statusPath=(operationId:string)=>`${base}/publications/${operationId}`;
  const load=useCallback(async()=>{
    const [draft,records]=await Promise.all([
      ownerGet<{draft:{revision:number}}>(`${base}/draft`),
      ownerGet<{releases:Entry[]}>(`${base}/releases`)]);
    if(!mounted.current)return;
    setRevision(draft.draft.revision);setHistory(records.releases);
    const current=records.releases.find(x=>x.active);if(current)setActive(current.releaseId);
    const known=window.sessionStorage.getItem(scopedKey);
    if(known&&/^[a-f0-9-]{36}$/i.test(known)){
      try{const state=await ownerGet<Status>(statusPath(known));
        if(mounted.current){setStatus(state);setActive(state.activeReleaseId);}}
      catch{window.sessionStorage.removeItem(scopedKey);}
    }
  },[base,scopedKey]);
  useEffect(()=>{mounted.current=true;void load().catch(()=>setNotice('Unable to refresh saved draft or release history. No publication was attempted.'))
    .finally(()=>setLoading(false));return()=>{mounted.current=false;};},[load]);
  async function doWork(task:()=>Promise<void>){if(busy)return;setBusy(true);
    try{await task();}catch(e){setNotice(e instanceof OwnerRequestError?`${explain(e.code)} (${e.code??e.status})`:
      'The request is uncertain. Review the saved draft and operation status before trying again.');}
    finally{setBusy(false);}
  }
  async function validate(){await doWork(async()=>{
    setReport(null);setConfirmPublish(false);
    const saved=await ownerGet<{draft:{revision:number}}>(`${base}/draft`);
    setRevision(saved.draft.revision);
    const candidate=await postReport(`${base}/publish/validate`);
    if(candidate.revision!==saved.draft.revision){setNotice('Another save happened during validation. Run the checks again.');return;}
    setReport(candidate);
    setNotice(candidate.valid?'The saved draft passed server preflight. Publish still requires explicit confirmation.':
      `${candidate.blockers.length} blocker(s) prevent publication. The currently active release is unchanged.`);
  });}
  async function publish(){if(!report?.valid||!confirmPublish||busy||revision===null||report.revision!==revision)return;
    await doWork(async()=>{
      // A stable per-revision key enables safe retry if the response is lost after commit.
      let key=window.sessionStorage.getItem(scopedIntent);
      if(!key||!key.startsWith(`${revision}:`)){key=`${revision}:${crypto.randomUUID()}`;
        window.sessionStorage.setItem(scopedIntent,key);}
      const token=key.slice(key.indexOf(':')+1);
      const response=await ownerRequest<Status>(`${base}/publish`,'POST',{draftRevision:revision},
        {'If-Match':`"rev-${revision}"`,'Idempotency-Key':token});
      setStatus(response);setActive(response.activeReleaseId);
      window.sessionStorage.setItem(scopedKey,response.operationId);
      setConfirmPublish(false);setReport(null);
      setNotice(response.activeReleaseId===response.releaseId?
        'The release was activated. Propagation may still be pending; verify its status before claiming delivery is complete.':
        'The operation was accepted but activation is not yet confirmed. Check the status.');
      await load();
    });
  }
  async function checkStatus(){await doWork(async()=>{
    const id=status?.operationId??window.sessionStorage.getItem(scopedKey);
    if(!id){setNotice('No prior operation was recorded in this browser session. Refresh history instead.');return;}
    const latest=await ownerGet<Status>(statusPath(id));setStatus(latest);setActive(latest.activeReleaseId);
    setNotice(latest.publicationState==='completed'?'The operation reports propagation confirmed by the configured adapter.':
      'The server has not confirmed complete propagation. The active pointer is shown separately.');
  });}
  async function recheck(){if(!status)return;await doWork(async()=>{
    const next=await ownerRequest<Status>(`${statusPath(status.operationId)}/recheck`,'POST',{});
    setStatus(next);setActive(next.activeReleaseId);
    setNotice(next.publicationState==='completed'?'Propagation check completed.':'Release pointer is unchanged. Propagation still needs verification.');
    await load();
  });}
  async function refresh(){await doWork(async()=>{await load();setReport(null);setConfirmPublish(false);
    setNotice('Reloaded authoritative draft revision and retained release history.');});}
  async function restore(releaseId:string){if(busy||restoreWord!=='RESTORE DRAFT'||revision===null)return;
    await doWork(async()=>{
      const latest=await ownerGet<{draft:{revision:number}}>(`${base}/draft`);
      if(latest.draft.revision!==revision){setRevision(latest.draft.revision);setRestoreWord('');
        setNotice('A newer autosave exists. Review the draft before restoring.');return;}
      const restoreKey=`gi-publication:restore:${accountId}:${portfolioId}:${releaseId}:${revision}`;
      let mutationId=window.sessionStorage.getItem(restoreKey);
      if(!mutationId){mutationId=crypto.randomUUID();window.sessionStorage.setItem(restoreKey,mutationId);}
      const result=await ownerRequest<{revision:number;status:string;activeReleaseId:string|null}>(
        `${base}/releases/${releaseId}/restore-draft`,'POST',{confirmation:'RESTORE_DRAFT'},
        {'If-Match':`"rev-${revision}"`,'X-Client-Mutation-Id':mutationId});
      window.sessionStorage.removeItem(restoreKey);
      setRevision(result.revision);setActive(result.activeReleaseId);setRestoreChoice(null);setRestoreWord('');
      setReport(null);setConfirmPublish(false);
      setNotice(`Release restored to private saved draft revision ${result.revision}. Public content did NOT change. Review in the editor before publishing.`);
    });
  }
  return <div className="gi-publications" aria-busy={busy||loading}>
    <section className="gi-owner-panel"><h2>Release status</h2>
      <p><strong>Saved draft:</strong> {revision===null?'Unavailable':`revision ${revision}`} · <strong>Active release:</strong> {active??'None'}</p>
      <p>{active?<a href={canonicalUrl}>Open live portfolio (policy permitting)</a>:
        'No public release is active. A draft or protected preview is not publicly available.'}</p>
      <p className="gi-small-copy">Public and unlisted are separate visibility settings. Live moderation and disable policy still control access. Releases are not backups.</p>
      <div className="gi-publication-buttons"><button type="button" className="gi-button gi-button-secondary" onClick={()=>void refresh()} disabled={busy}>Refresh saved state</button>
        <a className="gi-button gi-button-secondary" href={`/dashboard/preview?portfolioId=${portfolioId}`}>Preview saved draft privately</a>
        <a className="gi-button gi-button-secondary" href={`/dashboard/portfolios/${portfolioId}/editor`}>Edit draft</a></div>
    </section>
    <section className="gi-owner-panel"><h2>Validate and publish</h2>
      <p>Publishing freezes the current server-saved draft into an immutable public release. Unsaved browser edits are excluded.</p>
      <button type="button" className="gi-button gi-button-primary" onClick={()=>void validate()} disabled={busy||loading}>Run publication checks</button>
      {report?<div className="gi-publication-report" aria-label="Publication validation results">
        <h3>{report.valid?'Ready for explicit publication review':'Publication blocked'}</h3>
        <p>Draft revision {report.revision} · {readable(report.canonicalPayloadBytes)} · {report.mediaRefs.length} media reference(s) · {report.routes.length} public route(s)</p>
        {report.blockers.length?<div role="alert"><strong>Blockers</strong><ul>{report.blockers.map((x,i)=><li key={i}><strong>{x.message}</strong> <span>{x.path}: {x.repair}</span></li>)}</ul></div>:null}
        {report.warnings.length?<div><strong>Warnings</strong><ul>{report.warnings.map((x,i)=><li key={i}>{x.message} {x.repair}</li>)}</ul></div>:null}
        {report.valid?<div className="gi-publication-confirm"><label><input type="checkbox" checked={confirmPublish} onChange={e=>setConfirmPublish(e.target.checked)}/>
          I reviewed this saved revision and explicitly choose to make its approved content publicly accessible.</label>
          <button type="button" className="gi-button gi-button-primary" disabled={!confirmPublish||busy||revision!==report.revision}
            onClick={()=>void publish()}>Publish revision {report.revision}</button></div>:null}
      </div>:null}
    </section>
    <section className="gi-owner-panel"><h2>Publication operation</h2>
      {status?<><p><strong>Operation:</strong> <code>{status.operationId}</code></p>
        <p><strong>Stage:</strong> {status.publicationState} · <strong>Activation:</strong> {status.activeReleaseId===status.releaseId&&status.activeReleaseId?'confirmed':'not confirmed'} </p>
        <p>Release: {status.releaseId??'not prepared'} · AI knowledge: {status.aiKnowledgeStatus}</p>
        {status.errorCode?<p role="alert">{explain(status.errorCode)}</p>:null}
        <div className="gi-publication-buttons"><button type="button" className="gi-button gi-button-secondary" disabled={busy} onClick={()=>void checkStatus()}>Get authoritative status</button>
          {status.activeReleaseId===status.releaseId&&status.activeReleaseId?<button type="button" className="gi-button gi-button-secondary" disabled={busy}
            onClick={()=>void recheck()}>Recheck cache propagation</button>:null}</div></>:
        <p>No operation has been loaded. If a request was interrupted, refresh the saved status before initiating another publication.</p>}
    </section>
    <section className="gi-owner-panel"><h2>Retained releases</h2>
      {history.length?<ol className="gi-publication-history">{history.map(entry=><li key={entry.releaseId}>
        <div><strong>Release {entry.sequence}</strong> {entry.active?'· Active':''}<p>{stamp(entry.createdAt)} · From draft {entry.draftRevision}</p>
          <p>{entry.mediaCount} media item(s){entry.mediaUnavailable?' · Media unavailable; restoration may be blocked':''}</p></div>
        <div className="gi-publication-buttons"><a className="gi-button gi-button-secondary" href={`/dashboard/portfolios/${portfolioId}/releases/${entry.releaseId}`}>
          Preview release privately</a>
          <button type="button" className="gi-button gi-button-secondary" disabled={busy||entry.mediaUnavailable}
            onClick={()=>{setRestoreChoice(restoreChoice===entry.releaseId?null:entry.releaseId);setRestoreWord('');}}>
            {restoreChoice===entry.releaseId?'Cancel restore':'Restore as private draft'}</button></div>
        {restoreChoice===entry.releaseId?<div className="gi-publication-restore"><p role="alert">This replaces the current saved working draft, not the live release. Any pending editor autosave must finish first. Open editor tabs may become stale.</p>
          <label>Type <strong>RESTORE DRAFT</strong> to confirm:<input autoComplete="off" value={restoreWord} onChange={e=>setRestoreWord(e.target.value)} maxLength={20}/></label>
          <button className="gi-button gi-button-primary" type="button" disabled={busy||restoreWord!=='RESTORE DRAFT'||revision===null}
            onClick={()=>void restore(entry.releaseId)}>Replace draft with release {entry.sequence}</button></div>:null}
      </li>)}</ol>:<p>No successful releases have been retained. Publication does not happen automatically.</p>}
    </section>
    <p className="gi-small-copy" role="status" aria-live="polite">{notice}</p>
  </div>;
}
