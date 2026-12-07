'use client';
import {useEffect,useState} from 'react';
import type {FieldDefinition,ContentItem} from '../../../domain/content/types.ts';
import {parseFieldValue} from '../../../domain/content/schema.ts';
import {parseRichText,exportMarkdown,importMarkdown} from '../../../domain/content/rich-text.ts';
import {canonicalJson} from '../../../shared/domain/limits.ts';
import type {CanvasView} from './contracts.ts';
import {sectionCollections,itemTitle,imageValue} from './media-preview-model.ts';
import PrivateImage from './private-image.tsx';

type ImageValue={mediaId:string;alt:string;caption?:string};
function MediaFields({view,value,change,label}:{view:CanvasView;value:ImageValue;change:(value:ImageValue)=>void;label:string}){
  const ids=view.doc.mediaRefs.filter(id=>{
    const info=view.media.find(m=>m.mediaId===id);
    return !info||(info.kind==='image'&&!info.privacyErased&&['ready_private','ready_public'].includes(info.state));
  });
  return <div className="gi-content-image-fields">
    <PrivateImage key={value.mediaId} view={view} mediaId={value.mediaId} alt={value.alt} caption={value.caption}/>
    <div className="gi-content-image-inputs">
      <label className="gi-canvas-control">{label}<select value={value.mediaId} onChange={e=>{
        const mediaId=e.currentTarget.value,info=view.media.find(m=>m.mediaId===mediaId);
        change({...value,mediaId,alt:info?.altText||value.alt});}}>
        {!ids.some(id=>id===value.mediaId)?<option value={value.mediaId}>{value.mediaId?'Current image (unavailable or not attached)':'Choose an attached image'}</option>:null}
        {ids.map(id=>{const m=view.media.find(x=>x.mediaId===id);return <option key={id} value={id}>{m?.name??id}{m?.state==='ready_private'?' · private':''}</option>;})}
      </select></label>
      <label className="gi-canvas-control">Alternative text<input value={value.alt} maxLength={250} onChange={e=>change({...value,alt:e.currentTarget.value})}/></label>
      <label className="gi-canvas-control">Caption<input value={value.caption??''} maxLength={250} onChange={e=>change({...value,caption:e.currentTarget.value})}/></label>
    </div>
  </div>;
}
function ImageEditor({view,field,initial,commit}:{view:CanvasView;field:FieldDefinition;initial:unknown;commit:(v:unknown)=>boolean}){
  const single=field.type==='image';
  const current=single?(imageValue(initial)?[imageValue(initial)!]:[]):(Array.isArray(initial)?initial.map(imageValue).filter((x):x is ImageValue=>x!==null):[]);
  const fingerprint=JSON.stringify(current);
  const [values,setValues]=useState<ImageValue[]>(current);
  useEffect(()=>setValues(JSON.parse(fingerprint) as ImageValue[]),[fingerprint]);
  const change=(i:number,value:ImageValue)=>setValues(old=>old.map((v,j)=>j===i?value:v));
  const eligible=view.doc.mediaRefs.filter(id=>{const m=view.media.find(v=>v.mediaId===id);return !m||(m.kind==='image'&&!m.privacyErased&&['ready_private','ready_public'].includes(m.state));});
  return <div className="gi-content-field-edit">
    <p className="gi-canvas-help">{field.label} · use an existing attached image. <a href="/dashboard/tools/media">Manage uploads &amp; approval</a>.</p>
    {values.map((value,i)=><div key={i} className="gi-content-gallery-row"><MediaFields view={view} value={value} change={v=>change(i,v)} label={single?field.label:`Image ${i+1}`}/>
      {!single?<button type="button" onClick={()=>setValues(old=>old.filter((_,j)=>i!==j))}>Remove from this list</button>:null}</div>)}
    {eligible.length&&values.length<(single?1:field.validation?.maxItems??20)?<button type="button" onClick={()=>{
      const mediaId=eligible[0],info=view.media.find(x=>x.mediaId===mediaId);
      setValues(old=>[...old,{mediaId,alt:info?.altText??''}]);}}>Choose {single?'image':'another image'}</button>:null}
    <button type="button" disabled={JSON.stringify(values)===fingerprint||(single&&!values.length)} onClick={()=>{commit(single?values[0]:values);}}>Apply {field.label}</button>
  </div>;
}
function editorText(field:FieldDefinition,initial:unknown):{mode:'plain'|'number'|'boolean'|'markdown'|'json'|'lines'|'select';text:string}{
  if(field.type==='richText'){
    try{const parsed=parseRichText(initial??{type:'doc',version:1,blocks:[]});const text=exportMarkdown(parsed);
      if(canonicalJson(importMarkdown(text))===canonicalJson(parsed))return {mode:'markdown',text};
    }catch{/* Fall back to typed inert JSON; never discard the original AST. */}
    return {mode:'json',text:JSON.stringify(initial??{type:'doc',version:1,blocks:[]},null,2)};
  }
  if(field.type==='list'&&field.item?.type==='text'&&(!Array.isArray(initial)||initial.every(x=>typeof x==='string'&&!/[\r\n]/.test(x))))
    return {mode:'lines',text:Array.isArray(initial)?initial.join('\n'):''};
  if(field.type==='boolean')return {mode:'boolean',text:initial===true?'true':'false'};
  if(field.type==='number')return {mode:'number',text:String(initial??'')};
  if(field.type==='select')return {mode:'select',text:String(initial??'')};
  if(['text','email','date','url'].includes(field.type))return {mode:'plain',text:String(initial??'')};
  return {mode:'json',text:JSON.stringify(initial??(field.type==='list'?[]:{}),null,2)};
}
function TypedField({view,item,field}:{view:CanvasView;item:ContentItem;field:FieldDefinition}){
  const initial=item.fields[field.fieldId];
  const format=editorText(field,initial);
  const [text,setText]=useState(format.text),[error,setError]=useState('');
  useEffect(()=>{setText(format.text);setError('');},[format.text,format.mode]);
  function commit(value:unknown){
    try{const parsed=parseFieldValue(field,value,field.fieldId);
      const ok=view.execute({type:'setItemField',collectionId:item.collectionId,contentId:item.contentId,fieldId:field.fieldId,value:parsed});
      setError(ok?'':'The full draft rejected this edit. Your saved value remains unchanged.');return ok;
    }catch{setError('Invalid '+field.label+'. Review the field type and limits; the previous value is unchanged.');return false;}
  }
  function apply(){
    try{
      const value=format.mode==='number'?(text.trim()?Number(text):NaN):format.mode==='boolean'?text==='true':
        format.mode==='markdown'?importMarkdown(text):format.mode==='json'?JSON.parse(text):
        format.mode==='lines'?(text===''?[]:text.split(/\r?\n/)):text;
      commit(value);
    }catch{setError('Invalid structured content. Nothing has been changed.');}
  }
  const media=field.type==='image'||(field.type==='list'&&field.item?.type==='image');
  const publicField=item.ownerVisibility==='public_candidate'&&item.publicFieldIds.includes(field.fieldId);
  const long=format.mode==='json'||format.mode==='markdown'||format.mode==='lines'||(field.type==='text'&&(text.length>120||/summary|description|details|body/i.test(field.fieldId)));
  return <div className="gi-content-field">
    <div className="gi-content-field-label"><strong>{field.label}</strong><small>{publicField?'Public candidate':'Private'} · {field.type}</small></div>
    {media?<ImageEditor view={view} field={field} initial={initial} commit={commit}/>:<div className="gi-content-field-edit">
      {format.mode==='boolean'?<label className="gi-canvas-control"><input type="checkbox" checked={text==='true'} onChange={e=>setText(String(e.currentTarget.checked))}/> {field.label}</label>:
        format.mode==='select'?<label className="gi-canvas-control"><select aria-label={field.label} value={text} onChange={e=>setText(e.currentTarget.value)}><option value="" disabled>Choose option</option>{field.options?.map(o=><option key={o.optionId} value={o.optionId}>{o.label}</option>)}</select></label>:
        long?<textarea aria-label={field.label} rows={format.mode==='json'||format.mode==='markdown'?8:5} value={text} onChange={e=>setText(e.currentTarget.value)}
          maxLength={format.mode==='json'?150000:format.mode==='markdown'?40000:format.mode==='lines'?undefined:field.validation?.maxLength??10000}/>:
        <input aria-label={field.label} type={format.mode==='number'?'number':field.type==='date'?'date':field.type==='email'?'email':field.type==='url'?'url':'text'}
          value={text} maxLength={field.validation?.maxLength??(field.type==='url'?2048:field.type==='email'?254:10000)} onChange={e=>setText(e.currentTarget.value)}/>}
      {format.mode==='json'?<small className="gi-canvas-help">Typed JSON (validated, never executed). Original structure is preserved unless you apply a change.</small>:
        format.mode==='lines'?<small className="gi-canvas-help">One list item per line.</small>:format.mode==='markdown'?<small className="gi-canvas-help">Safe Markdown.</small>:null}
      <div className="gi-content-field-actions"><button type="button" disabled={text===format.text&&initial!==undefined} onClick={apply}>Apply change</button>
        {text!==format.text?<button type="button" onClick={()=>{setText(format.text);setError('');}}>Reset field</button>:null}</div>
    </div>}
    {error?<p role="alert" className="gi-canvas-warning">{error}</p>:null}
  </div>;
}
export function CollectionPreview({view}:{view:CanvasView}){
  const groups=sectionCollections(view.doc,view.activeSection.sectionId);
  if(!groups.some(g=>g.items.length))return null;
  return <div className="gi-content-collection-preview"><p className="gi-eyebrow">TYPED CONTENT / PRIVATE WORKSPACE</p>
    {groups.map(g=>g.items.length?<section key={g.definition.collectionId}><h3>{g.definition.displayName} <small>({g.items.length})</small></h3>
      <div className="gi-content-preview-cards">{g.items.map(item=>{
        const image=imageValue(item.fields.image)??(Array.isArray(item.fields.gallery)?imageValue(item.fields.gallery[0]):null);
        return <article key={item.contentId} className="gi-canvas-repeater-card">
          {image?<PrivateImage key={image.mediaId} view={view} {...image}/>:null}<strong>{itemTitle(item.fields,item.slug??'Content item')}</strong>
          {typeof item.fields.summary==='string'?<p>{item.fields.summary}</p>:null}
          <small>{item.ownerVisibility==='draft_only'?'Private draft':'Public candidate'}</small>
        </article>;})}</div></section>:null)}
    <p className="gi-canvas-help">This is a private content overview, not extra authored blocks or a public release preview.</p>
  </div>;
}
export default function SectionContent({view,openLayout}:{view:CanvasView;openLayout:()=>void}){
  const [all,setAll]=useState(false);
  const groups=all?view.doc.collectionDefinitions.map(definition=>({definition,items:view.doc.contentCollections.find(c=>c.collectionId===definition.collectionId)?.items??[]})):
    sectionCollections(view.doc,view.activeSection.sectionId);
  return <div className="gi-section-content" aria-label="Edit typed section content">
    <div className="gi-content-heading"><div><p className="gi-eyebrow">OWNER DRAFT / CONTENT</p><h2>{all?'All collections':view.activeSection.title}</h2>
      <p>{groups.reduce((sum,g)=>sum+g.items.length,0)} items · {groups.length} collections. Apply each changed field before switching sections; the existing draft autosave will save applied edits privately.</p></div>
      <div className="gi-owner-actions"><button type="button" onClick={()=>setAll(x=>!x)}>{all?'Only current section':'Show all collections'}</button><button type="button" onClick={openLayout}>Edit visual layout</button></div></div>
    {!all&&view.activeSection.type==='hero'?<section className="gi-owner-panel"><h3>Hero identity</h3><p>Edit the name, professional identity and introduction separately after saving your pending changes.</p>
      <a href={`/dashboard/portfolios/${view.portfolioId}/hero`}>Edit Hero identity</a></section>:null}
    {!all&&view.activeSection.type==='blog'?<section className="gi-owner-panel"><h3>Writing &amp; integrations</h3><p>The RSS source and reviewed articles are managed separately.</p><a href="/dashboard/tools/feeds">Manage writing &amp; feeds</a></section>:null}
    {groups.map(g=><section key={g.definition.collectionId} className="gi-content-group gi-owner-panel"><h3>{g.definition.displayName} <small>· {g.items.length} items</small></h3>
      {g.items.length?<div className="gi-content-item-list">{g.items.map((item,index)=><details key={item.contentId} className="gi-content-item">
        <summary><span>{itemTitle(item.fields,item.slug??`Item ${index+1}`)}</span><small>{item.ownerVisibility==='draft_only'?'PRIVATE DRAFT':'PUBLIC CANDIDATE'}</small></summary>
        <div className="gi-content-item-body"><div className="gi-content-field-actions"><button type="button" disabled={index===0} onClick={()=>view.execute({type:'moveItem',collectionId:item.collectionId,contentId:item.contentId,step:-1})}>Move up</button>
          <button type="button" disabled={index===g.items.length-1} onClick={()=>view.execute({type:'moveItem',collectionId:item.collectionId,contentId:item.contentId,step:1})}>Move down</button></div>
          {g.definition.fields.map(field=><TypedField key={`${item.contentId}-${field.fieldId}`} view={view} item={item} field={field}/>)}</div>
      </details>)}</div>:<p>No saved items in this collection.</p>}</section>)}
    {!groups.length?<p>No typed collection belongs to this section. Use Edit visual layout to edit its authored blocks.</p>:null}
    <p className="gi-canvas-help">Private fields, media approval, and publication permissions are not changed by this editor. The existing workspace supports editing and ordering saved items, not adding or deleting collection records.</p>
  </div>;
}
