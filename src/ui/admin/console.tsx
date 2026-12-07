'use client';
/** Deliberately narrow admin surface. No arbitrary DB queries, tenant drafts, or editable roles. */
import {useEffect,useState} from 'react';
interface Report{reportId:string;kind:string;reasonCode:string;portfolioId:string;createdAt:string;status:string;}
interface Detail extends Report{publicRoute:string;description:string;reviewedAt:string|null;resolutionCode:string|null;}
interface Deletion{operationId:string;stage:string;checkpoint:string;updatedAt:string;errorCode:string|null;}
interface Policy{policyId:string;scope:string;targetId:string|null;reasonCode:string;issuedAt:string;active:boolean;}
interface ModerationState{portfolioId:string;slug:string;status:string;securityVersion:number;
  activeReleaseId:string|null;policies:Policy[];contentIds:string[];}
type ReportState='new'|'under_review'|'resolved'|'dismissed';
async function fetchJson<T>(path:string):Promise<T>{const res=await fetch(path,{credentials:'same-origin',cache:'no-store'});
  if(!res.ok)throw new Error(`Read unavailable (${res.status}).`);return res.json() as Promise<T>;}
async function adminWrite<T>(path:string,body:unknown):Promise<T>{
  const csrf=await fetchJson<{csrfToken:string}>('/api/v1/accounts/me/csrf');
  const res=await fetch(path,{method:'POST',credentials:'same-origin',cache:'no-store',
    headers:{'Content-Type':'application/json','X-CSRF-Token':csrf.csrfToken},body:JSON.stringify(body)});
  if(!res.ok)throw new Error(`Mutation refused (${res.status}); reauthenticate if necessary.`);
  return res.json() as Promise<T>;
}
export default function AdminConsole(){
  const [reports,setReports]=useState<Report[]>([]),[selected,setSelected]=useState<Detail|null>(null);
  const [filter,setFilter]=useState<ReportState>('new'),[message,setMessage]=useState('');
  const [busy,setBusy]=useState(false),[portfolio,setPortfolio]=useState(''),[policy,setPolicy]=useState<ModerationState|null>(null);
  const [contentId,setContentId]=useState(''),[reason,setReason]=useState('policy_violation');
  const [adminStatus,setAdminStatus]=useState('Not requested'),[resolution,setResolution]=useState('policy_violation');
  const [deletions,setDeletions]=useState<Deletion[]>([]);
  const loadReports=async(status:ReportState)=>{setBusy(true);setMessage('');setSelected(null);
    try{const out=await fetchJson<{items:Report[]}>(`/api/v1/admin/reports?status=${status}&limit=20`);
      setReports(out.items);}catch(e){setMessage(String(e));}finally{setBusy(false);}};
  useEffect(()=>{void loadReports('new');},[]);
  const showDetail=async(id:string)=>{setBusy(true);try{setSelected(await fetchJson<Detail>(`/api/v1/admin/reports/${id}`));}
    catch(e){setMessage(String(e));}finally{setBusy(false);}};
  const resolve=async(action:'under_review'|'resolved'|'dismissed')=>{
    if(!selected||!window.confirm(`Apply ${action} to this report?`))return;
    setBusy(true);try{
      await adminWrite(`/api/v1/admin/reports/${selected.reportId}/resolve`,{action,
        reasonCode:resolution,expectedStatus:selected.status});
      setSelected(null);await loadReports(filter);setMessage('Report action recorded and audited.');
    }catch(e){setMessage(String(e));}finally{setBusy(false);}};
  const findPortfolio=async(id=portfolio)=>{setBusy(true);setMessage('');
    try{const result=await fetchJson<ModerationState>(`/api/v1/admin/portfolios/${id}/moderation`);
      setPolicy(result);setPortfolio(result.portfolioId);}
    catch(e){setPolicy(null);setMessage(String(e));}finally{setBusy(false);}};
  const moderate=async(action:'apply'|'lift',scope:'portfolio'|'content_item')=>{
    if(!policy||!window.confirm(`${action==='apply'?'Apply':'Lift'} ${scope} moderation on ${policy.slug}?`))return;
    setBusy(true);try{const target=scope==='content_item'?contentId.trim():'';
      const path=`/api/v1/admin/portfolios/${policy.portfolioId}`+
        (target?`/content/${encodeURIComponent(target)}/moderation`:'/moderation');
      const result=await adminWrite<{securityVersion:number}>(path,{action,scope,
        effect:scope==='portfolio'?'suspend':'deny_public',reasonCode:reason,
        expectedSecurityVersion:policy.securityVersion});
      if(!result.securityVersion)throw new Error('Policy change not confirmed.');
      await findPortfolio(policy.portfolioId);setMessage('Live policy updated and audit committed.');
    }catch(e){setMessage(String(e));}finally{setBusy(false);}};
  const loadDeletions=async()=>{setBusy(true);setMessage('');try{
    const out=await fetchJson<{items:Deletion[]}>('/api/v1/admin/deletions');setDeletions(out.items);
   }catch(e){setMessage(String(e));}finally{setBusy(false);}};
  const reconcile=async(id:string)=>{if(!window.confirm('Run the next bounded cleanup checkpoints for this deletion?'))return;
    setBusy(true);try{
      const result=await adminWrite<{stage:string}>(`/api/v1/admin/deletions/${id}/reconcile`,{});
      await loadDeletions();setMessage(`Reconciliation: ${result.stage}. Never assume completion until acknowledged.`);
    }catch(e){setMessage(String(e));}finally{setBusy(false);}};
  return <div className="gi-admin-console">
    <section className="gi-owner-panel"><h2>Deletion reconciliation</h2>
      <p>Only operations with confirmed media deletion may finish. Reconciliation is a deliberate operator step;
        an unavailable object store remains retryable.</p>
      <button type="button" disabled={busy} onClick={()=>void loadDeletions()}>Load pending deletions</button>
      {deletions.length?<ul>{deletions.map(op=><li key={op.operationId}>
        {op.stage} / {op.checkpoint} ({new Date(op.updatedAt).toLocaleDateString()})
        <button type="button" disabled={busy} onClick={()=>void reconcile(op.operationId)}>Run safe cleanup</button>
      </li>)}</ul>:<p>No pending deletion operations are loaded.</p>}
    </section>

    <section className="gi-owner-panel"><h2>Operations & health</h2><p>Unproven integrations are shown as unknown, not healthy.</p>
      <button type="button" disabled={busy} onClick={()=>{void fetchJson<Record<string,unknown>>('/api/v1/admin/status')
        .then(data=>setAdminStatus(JSON.stringify(data,null,2))).catch(e=>setAdminStatus(String(e)));}}>Refresh redacted status</button>
      <pre className="gi-admin-diagnostics">{adminStatus}</pre>
      <p>Private audit history is available only through the restricted <code>/api/v1/admin/audit</code> endpoint.</p>
    </section>
    <section className="gi-owner-panel"><h2>Safety reports</h2>
      <label>Queue <select value={filter} disabled={busy} onChange={e=>{const next=e.target.value as ReportState;
        setFilter(next);void loadReports(next);}}>
        <option value="new">New</option><option value="under_review">Under review</option>
        <option value="resolved">Resolved</option><option value="dismissed">Dismissed</option></select></label>
      <button type="button" disabled={busy} onClick={()=>void loadReports(filter)}>Reload queue</button>
      {reports.length?<ul>{reports.map(r=><li key={r.reportId}>
        <button disabled={busy} type="button" onClick={()=>void showDetail(r.reportId)}>
          {r.kind} · {r.reasonCode} · {r.portfolioId} · {new Date(r.createdAt).toLocaleDateString()}</button>
      </li>)}</ul>:<p>No reports returned in this queue.</p>}
      {selected?<article className="gi-admin-detail"><h3>Report detail</h3>
        <dl><dt>Portfolio</dt><dd>{selected.portfolioId}</dd>
          <dt>Route</dt><dd>{selected.publicRoute}</dd><dt>Reason</dt><dd>{selected.reasonCode}</dd>
          <dt>Description</dt><dd>{selected.description||'No additional explanation'}</dd>
          <dt>Status</dt><dd>{selected.status}</dd></dl>
        {['new','under_review'].includes(selected.status)?<>
          <label>Decision reason <select value={resolution} onChange={e=>setResolution(e.target.value)}>
            <option value="policy_violation">Policy violation</option><option value="impersonation">Impersonation</option>
            <option value="phishing">Phishing</option><option value="malware">Malware</option>
            <option value="harassment">Harassment</option><option value="other">Other</option></select></label>
          <div className="gi-admin-actions"><button disabled={busy} onClick={()=>void resolve('under_review')}>Mark in review</button>
            <button disabled={busy} onClick={()=>void resolve('resolved')}>Resolve</button>
            <button disabled={busy} onClick={()=>void resolve('dismissed')}>Dismiss</button></div>
        </>:null}
        <button type="button" onClick={()=>{setPortfolio(selected.portfolioId);void findPortfolio(selected.portfolioId);}}>View portfolio policy</button>
      </article>:null}
    </section>
    <section className="gi-owner-panel"><h2>Live moderation overlay</h2>
      <p>Get the latest version before applying or lifting a rule. Moderation never edits a published release.</p>
      <label>Portfolio ID <input value={portfolio} onChange={e=>setPortfolio(e.target.value)} maxLength={36}/></label>
      <button type="button" disabled={busy||portfolio.length!==36} onClick={()=>void findPortfolio()}>Load live policy</button>
      {policy?<div><p><strong>{policy.slug}</strong> · Status: {policy.status} · Version: {policy.securityVersion}</p>
        <p>{policy.policies.length} active moderation rules.</p>
        <ul>{policy.policies.map(p=><li key={p.policyId}>{p.scope}{p.targetId?` / ${p.targetId}`:''} - {p.reasonCode}</li>)}</ul>
        <label>Reason <select value={reason} onChange={e=>setReason(e.target.value)}>
          <option value="policy_violation">Policy violation</option><option value="impersonation">Impersonation</option>
          <option value="phishing">Phishing</option><option value="malware">Malware</option>
          <option value="harassment">Harassment</option><option value="other">Other</option></select></label>
        <div className="gi-admin-actions"><button disabled={busy} type="button" onClick={()=>void moderate('apply','portfolio')}>Suspend portfolio</button>
          <button disabled={busy} type="button" onClick={()=>void moderate('lift','portfolio')}>Lift portfolio suspension</button></div>
        <label>Published content ID <input maxLength={120} value={contentId} onChange={e=>setContentId(e.target.value)}/></label>
        <p>Eligible released content IDs (maximum 80): {policy.contentIds.join(', ')||'None'}</p>
        <div className="gi-admin-actions"><button disabled={busy||!contentId} onClick={()=>void moderate('apply','content_item')}>Suppress item</button>
          <button disabled={busy||!contentId} onClick={()=>void moderate('lift','content_item')}>Lift item suppression</button></div>
      </div>:null}
    </section>
    <p role="status">{message}</p>
  </div>;
}
