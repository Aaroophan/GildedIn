'use client';
import {useEffect,useState} from 'react';
import {OwnerRequestError,ownerRequest} from './request.ts';
interface LibraryItem {mediaId:string;kind:'image'|'resume_pdf';state:string;name:string;bytes:number;
  verifiedMime:string|null;createdAt:string;image?:{width:number;height:number};altText:string;
  decorative:boolean;crop:'none'|'square'|'wide'|'portrait';focal:{x:number;y:number};
  referencedByDraft:boolean;retainedReleaseReferences:number;privacyErased:boolean;reservationId?:string;}
interface Library {items:LibraryItem[];quota:{usedBytes:number;reservedBytes:number;originalFileCount:number;
  reservedFiles:number;physicalBytes:number};limits:{originalBytes:number;originalFiles:number};}
const formatBytes=(n:number)=>`${(n/1048576).toFixed(2)} MiB`;
async function csrfProof():Promise<string>{
  const res=await fetch('/api/v1/accounts/me/csrf',{credentials:'same-origin',cache:'no-store'});
  if(!res.ok)throw new OwnerRequestError(res.status);
  const data=await res.json() as {csrfToken?:string};if(!data.csrfToken)throw new OwnerRequestError(503);
  return data.csrfToken;
}
function explain(code?:string){if(code==='MEDIA_GLOBAL_CAP')return 'The platform’s global safe storage allowance is full. No charges will be incurred.';
  if(code==='MEDIA_QUOTA')return 'Your portfolio has reached its original-file or byte allowance.';
  if(code==='MEDIA_UNSAFE')return 'The file could not be safely verified and was not accepted.';
  if(code==='MEDIA_IN_USE')return 'The media is still referenced by the draft or a retained publication.';
  return 'The operation was not accepted. Check your session, file, quota and provider status.';}
export default function MediaLibrary({portfolioId,initial}:{portfolioId:string;initial:Library}){
  const [library,setLibrary]=useState(initial),[file,setFile]=useState<File|null>(null);
  const [progress,setProgress]=useState('No upload in progress.'),[busy,setBusy]=useState(false);
  const [notice,setNotice]=useState('All images and PDFs in this library are owner-scoped.');
  const root=`/api/v1/portfolios/${portfolioId}/media`;
  const update=async()=>{const res=await fetch(root,{cache:'no-store',credentials:'same-origin'});
    if(!res.ok)throw new OwnerRequestError(res.status);
    setLibrary(await res.json() as Library);};
  async function perform<T,>(fn:()=>Promise<T>,success:string):Promise<T|undefined>{
    setBusy(true);try{const result=await fn();await update();setNotice(success);return result;}
    catch(e){setNotice(explain(e instanceof OwnerRequestError?e.code:undefined));}
    finally{setBusy(false);}
    return undefined;
  }
  async function upload(){if(!file||busy)return;
    const sizeLimit=file.type==='application/pdf'?2097152:1048576;
    if(file.size<1||file.size>sizeLimit){setNotice('The file exceeds its allowed size.');return;}
    await perform(async()=>{
      const token=crypto.randomUUID(),proof=await csrfProof();setProgress('Requesting private quota reservation…');
      const intent=await fetch(`${root}/intents`,{method:'POST',cache:'no-store',credentials:'same-origin',
        headers:{'Content-Type':'application/json','X-CSRF-Token':proof,'Idempotency-Key':token},
        body:JSON.stringify({name:file.name,mimeType:file.type,bytes:file.size})});
      if(!intent.ok){const problem=await intent.json() as {code?:string};throw new OwnerRequestError(intent.status,problem.code);}
      const claim=await intent.json() as {reservationId:string;uploadPath:string};
      setProgress('Uploading exact bytes to private staging…');
      const binary=await fetch(claim.uploadPath,{method:'PUT',cache:'no-store',credentials:'same-origin',
        headers:{'Content-Type':'application/octet-stream','X-CSRF-Token':proof},body:file});
      if(!binary.ok){const problem=await binary.json() as {code?:string};throw new OwnerRequestError(binary.status,problem.code);}
      setProgress('Verifying and normalizing the uploaded file…');
      const result=await ownerRequest(`${root}/intents/${claim.reservationId}/finalize`,'POST',{});
      setProgress('Verification finished. The file is private.');setFile(null);return result;
    },'Upload verified and saved privately. Approval is separate from publishing.');
  }
  useEffect(()=>()=>{setFile(null);},[]);
  return <div className="gi-media-layout">
    <section className="gi-owner-panel" aria-labelledby="media-upload-title">
      <h2 id="media-upload-title">Upload a private file</h2>
      <p>Images: PNG, JPG or WebP up to 1 MiB and 4096 × 4096 pixels. PDFs: up to 2 MiB.
        Unsupported, suspicious and malformed files are rejected. SVG and GIF uploads are not accepted.</p>
      <label className="gi-media-field">Choose an image or résumé PDF
        <input type="file" accept="image/png,image/jpeg,image/webp,application/pdf" disabled={busy}
          onChange={event=>setFile(event.currentTarget.files?.[0]??null)}/></label>
      {file?<p>{file.name} · {formatBytes(file.size)} · {file.type||'unknown format'}</p>:null}
      <button type="button" disabled={!file||busy} onClick={()=>void upload()}>
        {busy?'Working…':'Verify & upload privately'}</button>
      <p role="status" aria-live="polite">{progress}</p>
      <p>Storage is not guaranteed to be backed up. Private uploads cannot be retrieved through public URLs.</p>
    </section>
    <section className="gi-owner-panel" aria-labelledby="media-quota-title"><h2 id="media-quota-title">Original media allowance</h2>
      <p><strong>{formatBytes(library.quota.usedBytes)} of {formatBytes(library.limits.originalBytes)}</strong> committed</p>
      <progress max={library.limits.originalBytes} value={library.quota.usedBytes} aria-label="Original media storage used"/>
      <p>{library.quota.originalFileCount} of {library.limits.originalFiles} original files used;
        {` ${library.quota.reservedFiles}`} reserved pending uploads.</p>
      <p>{formatBytes(library.quota.reservedBytes)} reserved bytes · {formatBytes(library.quota.physicalBytes)} actual
        physical bytes (originals and verified variants).</p>
      <p>Global safe capacity is separate and may fill first. No payment or overage is available.</p>
      <button type="button" disabled={busy} onClick={()=>void perform(update,'Current media library refreshed.')}>Refresh</button>
    </section>
    <section className="gi-owner-panel gi-media-list" aria-labelledby="media-items-title">
      <h2 id="media-items-title">Owned media</h2><p role="status" aria-live="polite">{notice}</p>
      {library.items.length===0?<p>No files yet. Choose one above to begin.</p>:<ul>
        {library.items.map(m=><li key={m.mediaId}><MediaItem entry={m} root={root} portfolioId={portfolioId}
          busy={busy} perform={perform}/></li>)}
      </ul>}
    </section>
  </div>;
}
function MediaItem({entry:m,root,portfolioId,busy,perform}:{entry:LibraryItem;root:string;
  portfolioId:string;busy:boolean;perform:<T>(fn:()=>Promise<T>,success:string)=>Promise<T|undefined>}){
  const [alt,setAlt]=useState(m.altText),[decorative,setDecorative]=useState(m.decorative);
  const [crop,setCrop]=useState(m.crop),[x,setX]=useState(m.focal.x),[y,setY]=useState(m.focal.y);
  const url=`${root}/${m.mediaId}/file`;
  const isReady=['ready_private','ready_public'].includes(m.state)&&!m.privacyErased;
  const isImage=m.kind==='image';
  return <article className="gi-media-card"><div className="gi-media-thumb">
    {isReady&&isImage?<img src={`${url}?variant=thumb`} alt="Private thumbnail for media management"
      style={{objectFit:'cover',objectPosition:`${x*100}% ${y*100}%`,aspectRatio:crop==='wide'?'16 / 9':crop==='portrait'?'3 / 4':crop==='square'?'1':'auto'}}/>:
      <span aria-hidden="true">{isImage?'▧':'PDF'}</span>}
    </div><div className="gi-media-details"><h3>{m.name}</h3>
      <p>{m.state.replaceAll('_',' ')} · {formatBytes(m.bytes)} {m.image?`· ${m.image.width} × ${m.image.height}`:''}</p>
      <p>{m.referencedByDraft?'In the private draft · ':''}{m.retainedReleaseReferences} retained release references</p>
      {isReady&&isImage?<fieldset disabled={busy} className="gi-media-settings"><legend>Image accessibility and focal point</legend>
        <label>Alt text <textarea rows={2} maxLength={300} value={alt} disabled={decorative}
          onChange={event=>setAlt(event.currentTarget.value)} placeholder="Describe the meaningful image"/></label>
        <label><input type="checkbox" checked={decorative} onChange={event=>setDecorative(event.currentTarget.checked)}/>
          Decorative; use an empty alternative</label>
        <label>Crop preset <select value={crop} onChange={e=>setCrop(e.currentTarget.value as typeof crop)}>
          <option value="none">None</option><option value="square">Square</option>
          <option value="wide">Wide</option><option value="portrait">Portrait</option></select></label>
        <label>Horizontal focal point <input type="range" min="0" max="1" step="0.05" value={x}
          onChange={e=>setX(Number(e.currentTarget.value))}/></label>
        <label>Vertical focal point <input type="range" min="0" max="1" step="0.05" value={y}
          onChange={e=>setY(Number(e.currentTarget.value))}/></label>
        <button type="button" disabled={busy||(!decorative&&!alt.trim())}
          onClick={()=>void perform(()=>ownerRequest(`${root}/${m.mediaId}/approve`,'POST',
            {altText:alt,decorative,crop,focal:{x,y}}),'Image approved as a future release candidate. Nothing was published.')}>Save accessibility & approve</button>
      </fieldset>:null}
      <div className="gi-media-actions">
        {m.reservationId?<button type="button" disabled={busy} onClick={()=>void perform(
          ()=>ownerRequest(`${root}/intents/${m.reservationId}`,'DELETE',{}),
          'Unused upload reservation canceled and staged bytes cleaned.')}>Cancel unfinished upload</button>:null}
        {isReady?<a href={`${url}?variant=${isImage?'display':'pdf'}`} target="_self">
          {isImage?'View normalized image':'Download private PDF'}</a>:null}
        {isReady&&isImage?<a href={`${url}?variant=display&download=1`}>Download</a>:null}
        {isImage&&m.state==='ready_public'?<a href={`/dashboard/portfolios/${portfolioId}/editor?mediaId=${m.mediaId}`}>
          Use in private canvas</a>:null}
        {!m.privacyErased&&m.state!=='deleted'?<button type="button" disabled={busy}
          onClick={()=>{if(window.confirm('Remove this file? Ordinary deletion is refused if any draft or retained release still uses it.'))
            void perform(()=>ownerRequest(`${root}/${m.mediaId}`,'DELETE',{}),'Delete request processed.');}}>Delete unused</button>:null}
        {!m.privacyErased&&m.state!=='deleted'?<button type="button" disabled={busy}
          onClick={()=>{if(window.confirm('Privacy erasure blocks all app delivery immediately, including historical references. You may break existing published content. Continue?')&&
            window.confirm('Confirm permanent media erasure. Recent sign-in is required.'))
            void perform(()=>ownerRequest(`${root}/${m.mediaId}/erase`,'POST',{}),'Erasure requested. Cached external copies may persist.');}}>Erase for privacy</button>:null}
      </div>
      {m.kind==='resume_pdf'&&isReady?<p>PDFs stay private and download-only until an isolated viewer and full parser/scanner are verified. Structural screening is not a malware scan.</p>:null}
    </div></article>;
}
