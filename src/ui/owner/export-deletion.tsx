'use client';
/** Explicit export and irreversible deletion. Never store archive or deletion token in browser storage. */
import {useState} from 'react';
import {ownerRequest} from './request.ts';
export default function OwnerExportDeletion(){
  const [busy,setBusy]=useState(false),[typed,setTyped]=useState(''),[ack,setAck]=useState(false);
  const [status,setStatus]=useState('');
  async function exportData(){setBusy(true);setStatus('');
    try{
      const response=await fetch('/api/v1/accounts/me/export',{credentials:'same-origin',cache:'no-store'});
      if(!response.ok)throw new Error(response.status===403?'Recent sign-in required. Sign out and sign in again.':
        'Export is unavailable. No archive was generated.');
      const blob=await response.blob();if(blob.size>21*1024*1024||blob.size<100)throw new Error('Invalid export response.');
      const url=URL.createObjectURL(blob);const anchor=document.createElement('a');
      anchor.href=url;anchor.download='gildedin-owner-export.zip';document.body.append(anchor);anchor.click();anchor.remove();
      // Give the browser time to attach the download before revoking the in-memory URL.
      window.setTimeout(()=>URL.revokeObjectURL(url),30000);setStatus('Export created. Check your browser downloads; save it privately.');
    }catch(e){setStatus(e instanceof Error?e.message:'Export unavailable.');}finally{setBusy(false);}
  }
  async function erase(){
    if(busy||typed!=='DELETE MY ACCOUNT'||!ack)return;
    if(!window.confirm('Permanently delete this account and make its portfolio unavailable now? This cannot be undone.'))return;
    setBusy(true);setStatus('');
    try{
      const response=await ownerRequest<{publicSuppressed:boolean;cleanupStage:string}>(
        '/api/v1/accounts/me/delete','POST',{confirmDelete:true},{'Idempotency-Key':crypto.randomUUID()});
      if(!response.publicSuppressed)throw new Error('Deletion was not acknowledged.');
      setStatus('Public access is disabled. Cleanup is staged and may need administrator reconciliation.');
      window.location.assign('/login');
    }catch(e){setStatus(e instanceof Error?e.message:'Deletion not confirmed.');}finally{setBusy(false);}
  }
  return <div className="gi-owner-panel">
    <section aria-labelledby="gi-export-title"><h2 id="gi-export-title">Export your portfolio</h2>
      <p>Download a private ZIP with your saved draft, schemas, layout, SEO settings, retained published revisions,
        and verified original media where available. The manifest identifies unavailable files.
        Contact messages and provider-controlled backups are not included.</p>
      <p><strong>Reauthentication:</strong> sign out and sign back in if the server requires fresh authentication.</p>
      <button type="button" disabled={busy} onClick={()=>void exportData()}>{busy?'Working…':'Download private export ZIP'}</button>
    </section>
    <hr/>
    <section aria-labelledby="gi-delete-title"><h2 id="gi-delete-title">Permanently delete your account</h2>
      <p>Deletion immediately disables public viewing, contact, discovery and Gilden and invalidates owner sessions.
        Database and media cleanup is irreversible and can require retries. External caches and provider-managed backups
        have separate retention. Old usernames remain reserved against impersonation.</p>
      <label>Type DELETE MY ACCOUNT to confirm
        <input value={typed} maxLength={24} autoComplete="off" onChange={event=>setTyped(event.target.value)} disabled={busy}/></label>
      <label className="gi-contact-check"><input type="checkbox" checked={ack} onChange={event=>setAck(event.target.checked)}
        disabled={busy}/> I understand that I may lose my portfolio and content permanently.</label>
      <button type="button" disabled={busy||typed!=='DELETE MY ACCOUNT'||!ack} onClick={()=>void erase()}>
        Request permanent account deletion</button>
    </section>
    {status?<p role="status">{status}</p>:null}
  </div>;
}
