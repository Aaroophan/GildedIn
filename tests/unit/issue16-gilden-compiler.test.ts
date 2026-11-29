/** Release-only Gilden compiler fixtures: explicit section/field approvals and private data. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {compilePublishRelease,restorableContent} from '../../src/domain/publishing/compiler.ts';
import {initialHeroSection} from '../../src/domain/content/model.ts';
import {projectCollectionDefinition} from '../../src/domain/content/projects.ts';
import {parseReleaseGildenSources} from '../../src/domain/gilden/knowledge.ts';
import type {DraftRecord,ReleaseRecord} from '../../src/domain/persistence/models.ts';
const id=(n:number)=>`${n.toString(16).padStart(8,'0')}-0000-4000-8000-${n.toString(16).padStart(12,'0')}`;
const NOW='2026-11-29T12:00:00.000Z',H=id(1),P=id(2),ITEM=id(3);
const privateNote='PRIVATE_PAYSLIP_SENTINEL_GILDEN_16';
const publicButAiDenied='PUBLIC_BUT_AI_DENIED_CUSTOM_SOURCE_16';
function fixture(approved=true):DraftRecord{
  const hero={...initialHeroSection(H as never),aiSectionApproved:approved};
  const projects={...hero,sectionId:P as never,type:'projects' as const,title:'Published Work',
    order:1,publicAnchor:'work',canvasRootId:'root_projects',aiSectionApproved:approved};
  const definition=projectCollectionDefinition('projects',1,P);
  definition.fields.push({fieldId:'private_note',name:'private_note',label:'Private note',type:'text',required:false,
    publicVisibility:'private',aiVisibility:'denied',searchable:false});
  definition.fields.push({fieldId:'new_public_field',name:'new_public_field',label:'New public field',type:'text',
    required:false,publicVisibility:'owner_choice',aiVisibility:'requires_explicit_approval',searchable:false});
  const item=(contentId:string,slug:string,visibility:'draft_only'|'public_candidate',sortOrder:number)=>({contentId,
    collectionId:'projects',schemaVersion:1,slug,fields:{title:'Reproducible Transaction Engine',
      summary:'A synthetic database project with documented testing.',private_note:privateNote,
      new_public_field:publicButAiDenied},categoryIds:[],sortOrder,featured:sortOrder===0,
    ownerVisibility:visibility,searchable:true,publicFieldIds:['title','summary','new_public_field'],
    aiApprovedFieldIds:approved?['title','summary']:[],createdAt:NOW,updatedAt:NOW});
  const nodes=[{nodeId:id(5),sectionId:H,componentType:'heading',componentVersion:1,
    props:{level:1},semanticRole:'h1',layout:{mode:'auto',flow:'column'},visualOrder:0,readingOrder:0,
    contentBinding:{source:'profile',fieldId:'displayName'},interaction:{kind:'none'}},
    {nodeId:id(6),sectionId:P,componentType:'repeater',componentVersion:1,
      props:{variant:'projectCards',maxVisible:20},layout:{mode:'auto',flow:'column'},visualOrder:0,readingOrder:0,
      contentBinding:{source:'collection',collectionId:'projects'},interaction:{kind:'none'}}];
  return {portfolioId:id(41) as never,profile:{displayName:'Synthetic Engineer',identityLabel:'Architect',
    introduction:'I build safe systems with explicit security boundaries and immutable publication.'},
    sections:[hero,projects],collectionDefinitions:[definition],contentCollections:[{collectionId:'projects',
      items:[item(ITEM,'tx-proof','public_candidate',0),item(id(4),'unpublished-case','draft_only',1)] as never}],
    nodes,mediaRefs:[],revision:0,schemaVersion:1,rendererVersion:'1',
    theme:{preset:'signature'},navigation:{},seo:{indexingEnabled:true},
    aiApprovals:{faqs:[],documents:[],articleIds:[]},createdAt:NOW,updatedAt:NOW,updatedBy:id(42) as never};
}
function published(draft:DraftRecord){
  const compiled=compilePublishRelease(draft,[],'synthetic-engineer');
  assert.equal(compiled.ok,true,JSON.stringify(compiled.ok?'':compiled.report.blockers));
  if(!compiled.ok)throw Error('Release validation rejected synthetic fixture');
  return compiled.prepared;
}
test('16.2,16.3 public but unapproved new fields and private notes are absent from AI knowledge',()=>{
  const draft=fixture(),release=published(draft),sources=release.payload.gildenSources as {sourceId:string;approvedText:string}[];
  assert.ok(sources.some(s=>s.sourceId==='hero:introduction'));
  assert.ok(sources.some(s=>s.sourceId===`item:${ITEM}:title`));
  assert.ok(sources.some(s=>s.sourceId===`item:${ITEM}:summary`));
  assert.equal(JSON.stringify(sources).includes(privateNote),false);
  assert.equal(JSON.stringify(sources).includes(publicButAiDenied),false);
  assert.equal(JSON.stringify(release.payload).includes(privateNote),false);
  assert.equal(JSON.stringify(release.payload).includes(publicButAiDenied),true);
});
test('16.1 entire AI candidate set stays empty when section consent was never granted',()=>{
  const draft=fixture(false),released=published(draft);
  assert.deepEqual(released.payload.gildenSources,[]);
  assert.equal((released.payload.contentCollections as unknown[]).length>0,true);
});
test('16.2 draft-only item never becomes model knowledge despite previously approved public section',()=>{
  const draft=fixture();const released=published(draft);
  assert.ok(!JSON.stringify(released.payload.gildenSources).includes('unpublished-case'));
  assert.ok(!JSON.stringify(released.payload.gildenSources).includes(id(4)));
});
test('16.2 approved curated FAQ enters only the next explicit published release',()=>{
  const draft=fixture();const previous=published(draft),before=JSON.stringify(previous.payload);
  draft.aiApprovals={faqs:[{id:'faqpublic',question:'What is published?',answer:'An approved public overview.',approved:true}],documents:[],articleIds:[]};
  const after=published(draft);
  assert.equal(JSON.stringify(previous.payload),before);
  assert.ok(JSON.stringify(after.payload.gildenSources).includes('faq:faqpublic'));
});
test('16.2,16.10 PDF excerpt is rejected until a verified scanner and redaction pipeline exist',()=>{
  const draft=fixture();draft.aiApprovals={faqs:[],documents:[{mediaId:id(20),text:'Public PDF annotation not scanned',
    approved:true,redactionReviewed:true}],articleIds:[]};
  const result=compilePublishRelease(draft,[],'synthetic-engineer');
  assert.equal(result.ok,false);
  if(result.ok)return;
  assert.ok(result.report.blockers.some(x=>x.code==='gilden_approval_invalid'));
});
test('16.3 restoring a published release cannot grant new AI approvals by itself',()=>{
  const draft=fixture(),r=published(draft);
  const restore=restorableContent(r.payload);
  assert.equal('aiApprovals' in restore,false);
  const active={...r,payload:r.payload,manifest:r.manifest} as unknown as ReleaseRecord;
  const parsed=parseReleaseGildenSources(active);
  assert.equal(parsed.length,(r.payload.gildenSources as unknown[]).length);
});
