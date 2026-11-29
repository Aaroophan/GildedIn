'use client';
/** Private AI settings: draft approval is a separate CAS from immediate audited policy.
 * Never mixes public chat or provider keys into the owner browser bundle. */
import {useCallback,useEffect,useState} from 'react';
import {ownerRequest,OwnerRequestError} from './request.ts';
interface Settings{name:string;greeting:string;tone:'professional'|'friendly'|'concise';
  placement:'bottom-right'|'bottom-left';theme:'navy'|'light';suggestedQuestions:string[];}
interface Section{sectionId:string;type:string;title:string;approved:boolean;}
interface Field{fieldId:string;label:string;approved:boolean;}
interface Item{contentId:string;sectionId?:string;summary:string;fields:Field[];}
interface Faq{id:string;question:string;answer:string;approved:true;}
interface Knowledge{sourceId:string;kind:string;approvedText:string;citationTarget:string;}
interface Status{portfolioId:string;revision:number;securityVersion:number;enabled:boolean;
  agreementAccepted:boolean;knowledgeStatus:string;activeReleaseId:string|null;settings:Settings;
  sections:Section[];items:Item[];faqs:Faq[];articleIds:string[];deniedSourceIds:string[];
  releasedSources:Knowledge[];usage:{monthlyUsed:number;monthlyLimit:number}|null;}
const defaults:Settings={name:'Gilden',greeting:'Hello! I can help you explore this published portfolio.',
  tone:'friendly',placement:'bottom-right',theme:'navy',suggestedQuestions:[]};
export default function GildenSettings({portfolioId}:{portfolioId:string}){
  const base=`/api/v1/portfolios/${portfolioId}/gilden`;
  const [data,setData]=useState<Status|null>(null),[settings,setSettings]=useState<Settings>(defaults);
  const [sections,setSections]=useState<string[]>([]),[items,setItems]=useState<{contentId:string;fields:string[]}[]>([]);
  const [faqs,setFaqs]=useState<Faq[]>([]),[agreement,setAgreement]=useState(false);
  const [questions,setQuestions]=useState<string[]>(['','','','']);
  const [working,setWorking]=useState(false),[message,setMessage]=useState('');
  const load=useCallback(async()=>{
    try{const response=await fetch(base,{credentials:'same-origin',cache:'no-store'});
      if(!response.ok)throw new OwnerRequestError(response.status);
      const next=await response.json() as Status;
      setData(next);setSettings(next.settings);setSections(next.sections.filter(s=>s.approved).map(s=>s.sectionId));
      setItems(next.items.map(i=>({contentId:i.contentId,fields:i.fields.filter(f=>f.approved).map(f=>f.fieldId)})));
      setFaqs(next.faqs);setAgreement(next.agreementAccepted);
      setQuestions(Array.from({length:4},(_,i)=>next.settings.suggestedQuestions[i]??''));setMessage('');
    }catch{setMessage('Could not load Gilden settings. Please check your sign-in and reload.');}},[base]);
  useEffect(()=>{void load();},[load]);
  async function run(action:()=>Promise<void>){setWorking(true);setMessage('');try{await action();}
    catch(e){setMessage(e instanceof OwnerRequestError&&e.status===409?
      'This portfolio or draft changed in another tab. Reload and review the latest version.':
      'Change was not saved. Gilden and the published portfolio remain in their previous state.');}
    finally{setWorking(false);}}
  const toggleSection=(id:string,checked:boolean)=>setSections(prev=>checked?[...prev,id]:prev.filter(x=>x!==id));
  const toggleField=(itemId:string,fieldId:string,checked:boolean)=>setItems(prev=>prev.map(x=>x.contentId===itemId?
    {...x,fields:checked?[...x.fields,fieldId]:x.fields.filter(f=>f!==fieldId)}:x));
  async function saveDraft(){if(!data)return;await run(async()=>{
    await ownerRequest(`${base}/draft`,'PUT',{sectionIds:sections,
      items:items.filter(x=>x.fields.length>0),faqs,documents:[],articleIds:data.articleIds},
      {'If-Match':`"rev-${data.revision}"`,'X-Client-Mutation-Id':crypto.randomUUID()});
    await load();setMessage('Knowledge selections saved privately. Publish a new release before Gilden can use them.');
  });}
  async function policy(enabled:boolean,denySourceId?:string){if(!data)return;await run(async()=>{
    await ownerRequest(base,'PUT',{enabled,agreement,
      settings:{...settings,suggestedQuestions:questions.map(q=>q.trim()).filter(Boolean)},
      ...(denySourceId?{denySourceId}:{})},
      {'If-Match':`"policy-${data.securityVersion}"`});
    await load();setMessage(enabled?'Gilden enabled against the current approved release.':
      'Gilden paused immediately. Previously delivered responses cannot be recalled.');
  });}
  async function rebuild(){await run(async()=>{
    const result=await ownerRequest<{status:string}>(`${base}/rebuild`,'POST',{});
    await load();setMessage(result.status==='ready'?'Current published knowledge is ready.':
      'No eligible current-release knowledge is available. Review approvals and publish again.');
  });}
  return <div className="gi-gilden-owner">
    <section className="gi-owner-panel" aria-labelledby="gi-ai-status">
      <h2 id="gi-ai-status">Live AI access</h2>
      <p><strong>Default: off.</strong> Publishing content does not enable Gilden. Gilden sends only approved published excerpts to an external AI provider when the operator has verified zero-charge and privacy eligibility.</p>
      <p role="status">{data?`Status: ${data.enabled?'Enabled':'Paused'} · Knowledge: ${data.knowledgeStatus} · Release: ${data.activeReleaseId??'none'}`:'Loading owner state…'}</p>
      {data?.usage?<p>Portfolio messages this month: {data.usage.monthlyUsed} of {data.usage.monthlyLimit}.</p>:
        <p>Usage counters unavailable or AI provider disabled; no message usage data is available.</p>}
      <label className="gi-gilden-check"><input type="checkbox" checked={agreement} onChange={e=>setAgreement(e.target.checked)}/>
        I agree to send the selected public facts and each visitor question to the configured external inference provider, subject to the privacy notice.</label>
      <div className="gi-gilden-actions">
        <button type="button" disabled={!data||working||!agreement||data.enabled} onClick={()=>void policy(true)}>Enable Gilden</button>
        <button type="button" disabled={!data||working||!data.enabled} onClick={()=>void policy(false)}>Pause Gilden immediately</button>
        <button type="button" disabled={!data||working} onClick={()=>void rebuild()}>Rebuild current-release knowledge</button>
        <button type="button" disabled={working} onClick={()=>void load()}>Reload current state</button>
      </div>
    </section>
    <section className="gi-owner-panel" aria-labelledby="gi-ai-persona">
      <h2 id="gi-ai-persona">Persona &amp; placement</h2>
      <p>These are safe display presets, not instructions that can override the assistant's security policy.</p>
      <fieldset disabled={!data||working} className="gi-gilden-fields">
        <label>Assistant display name<input maxLength={48} value={settings.name}
          onChange={e=>setSettings(x=>({...x,name:e.target.value}))}/></label>
        <label>Greeting<textarea maxLength={220} rows={2} value={settings.greeting}
          onChange={e=>setSettings(x=>({...x,greeting:e.target.value}))}/></label>
        <label>Tone<select value={settings.tone} onChange={e=>setSettings(x=>({...x,tone:e.target.value as Settings['tone']}))}>
          <option value="friendly">Friendly</option><option value="professional">Professional</option><option value="concise">Concise</option>
        </select></label>
        <label>Position<select value={settings.placement} onChange={e=>setSettings(x=>({...x,placement:e.target.value as Settings['placement']}))}>
          <option value="bottom-right">Bottom right</option><option value="bottom-left">Bottom left</option>
        </select></label>
        <label>Theme<select value={settings.theme} onChange={e=>setSettings(x=>({...x,theme:e.target.value as Settings['theme']}))}>
          <option value="navy">Navy</option><option value="light">Light</option>
        </select></label>
        <p>Suggested visitor questions (optional; at most four)</p>
        {questions.map((value,i)=><label key={i}>Question {i+1}
          <input maxLength={120} value={value} onChange={e=>setQuestions(old=>old.map((q,j)=>j===i?e.target.value:q))}/>
        </label>)}
      </fieldset>
      <button type="button" disabled={!data||working} onClick={()=>void policy(data?.enabled??false)}>Save live settings with revision check</button>
    </section>
    <section className="gi-owner-panel" aria-labelledby="gi-ai-approvals">
      <h2 id="gi-ai-approvals">Next publication: knowledge approvals</h2>
      <p>New sections and newly added fields start denied. Check only facts already approved for public visibility. These selections do not change the active release until Publish.</p>
      <fieldset disabled={!data||working} className="gi-gilden-fields">
        {data?.sections.map(section=><label key={section.sectionId} className="gi-gilden-check">
          <input type="checkbox" checked={sections.includes(section.sectionId)}
            onChange={e=>toggleSection(section.sectionId,e.target.checked)}/>
          {section.title} ({section.type})</label>)}
        {data?.items.filter(i=>i.fields.length>0).map(item=><div key={item.contentId} className="gi-gilden-fields-group">
          <strong>{item.summary}</strong>
          {item.fields.map(field=><label key={field.fieldId} className="gi-gilden-check">
            <input type="checkbox" checked={items.find(x=>x.contentId===item.contentId)?.fields.includes(field.fieldId)??false}
              disabled={!sections.includes(item.sectionId??'')}
              onChange={e=>toggleField(item.contentId,field.fieldId,e.target.checked)}/>{field.label}</label>)}
        </div>)}
        <h3>Curated questions &amp; answers</h3>
        <p>At most six. Avoid private email addresses, phone numbers and identifying contact details.</p>
        {faqs.map((faq,i)=><div key={faq.id} className="gi-gilden-fields-group">
          <label>Question<input maxLength={180} value={faq.question}
            onChange={e=>setFaqs(list=>list.map((f,j)=>j===i?{...f,question:e.target.value}:f))}/></label>
          <label>Approved answer<textarea rows={2} maxLength={700} value={faq.answer}
            onChange={e=>setFaqs(list=>list.map((f,j)=>j===i?{...f,answer:e.target.value}:f))}/></label>
          <button type="button" onClick={()=>setFaqs(list=>list.filter((_,j)=>j!==i))}>Remove FAQ</button>
        </div>)}
        <button type="button" disabled={faqs.length>=6} onClick={()=>setFaqs(list=>[...list,
          {id:crypto.randomUUID(),question:'',answer:'',approved:true}])}>Add FAQ</button>
      </fieldset>
      <div className="gi-gilden-actions"><button type="button" disabled={!data||working} onClick={()=>void saveDraft()}>Save AI approval draft</button>
        <a href="/dashboard/tools/publishing">Review &amp; publish a new release</a></div>
    </section>
    <section className="gi-owner-panel" aria-labelledby="gi-ai-preview">
      <h2 id="gi-ai-preview">Exact active-release knowledge preview</h2>
      <p>Only these current, explicitly approved excerpts can be sent. A field below is not the entire draft. No model input is generated from private, hidden or unapproved material.</p>
      {data?.releasedSources.length?<ul className="gi-gilden-knowledge">{data.releasedSources.map(s=><li key={s.sourceId}>
        <strong>{s.sourceId} ({s.kind})</strong><p>{s.approvedText}</p><small>Published source: {s.citationTarget}</small>
        <button type="button" disabled={working} onClick={()=>void policy(false,s.sourceId)}>Pause AI and revoke this source</button>
      </li>)}</ul>:<p>No approved current-release knowledge available. Publishing or granting consent alone never invents sources.</p>}
    </section>
    {message?<p role="status" aria-live="polite">{message}</p>:null}
  </div>;
}
