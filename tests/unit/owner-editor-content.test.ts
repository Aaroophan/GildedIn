import test from 'node:test';
import assert from 'node:assert/strict';
import {initialHeroSection,parseContentDraft} from '../../src/domain/content/model.ts';
import {projectCollectionDefinition} from '../../src/domain/content/projects.ts';
import {newEditorSection,applyCanvasCommand} from '../../src/domain/editor/commands.ts';
import {mergeEditorWorkspace} from '../../src/domain/editor/workspace.ts';
import {compileComposition} from '../../src/domain/composition/compiler.ts';
import {previewCollectionSections} from '../../src/domain/editor/preview-collections.ts';
import {ownerCanvasImagePath,sectionCollections,imageValue,itemTitle} from '../../src/ui/owner/canvas/media-preview-model.ts';
import {canonicalJson} from '../../src/shared/domain/limits.ts';
const id=(n:number)=>`${n.toString(16).padStart(8,'0')}-0000-4000-8000-${n.toString(16).padStart(12,'0')}`;
const P=id(1),H=id(2),A=id(3),S=id(4),M=id(5),M2=id(6),PUB=id(7),PRIV=id(8);
const date='2026-11-29T12:00:00.000Z';
function fixture(){
 const hero=initialHeroSection(H as never),about=newEditorSection('about',A,[hero]),projects=newEditorSection('projects',S,[hero,about]);
 const definition=projectCollectionDefinition('projects',1,S);
 const item=(privateItem:boolean)=>({contentId:privateItem?PRIV:PUB,collectionId:'projects',schemaVersion:1,
  slug:privateItem?'private-project':'public-project',fields:{title:privateItem?'Private title':'Public title',summary:'Published summary',role:'Private role',
    technologies:['TypeScript','Three.js'],gallery:[{mediaId:M,alt:'Approved image'},{mediaId:M2,alt:'Private image'}]},
  categoryIds:[],sortOrder:privateItem?1:0,featured:false,ownerVisibility:privateItem?'draft_only':'public_candidate',searchable:false,
  publicFieldIds:privateItem?[]:['title','summary','gallery','gallery.image'],aiApprovedFieldIds:[],createdAt:date,updatedAt:date});
 return parseContentDraft({profile:{displayName:'Synthetic Owner',identityLabel:'Engineer',introduction:'Example'},sections:[hero,about,projects],
  collectionDefinitions:[definition],contentCollections:[{collectionId:'projects',items:[item(false),item(true)]}],nodes:[],mediaRefs:[M,M2]});
}
test('owner image URL is exact, same-origin, restricted to the draft references',()=>{
 assert.equal(ownerCanvasImagePath(P,M,[M]),`/api/v1/portfolios/${P}/media/${M}/file?variant=display`);
 for(const media of [M2,'https://example.com/image.png','../file','<script>'])assert.equal(ownerCanvasImagePath(P,media,[M]),null);
 assert.equal(ownerCanvasImagePath('foreign/path',M,[M]),null);
});
test('typed media values never turn arbitrary strings into image URLs',()=>{
 assert.deepEqual(imageValue({mediaId:M,alt:'Example',caption:'Caption'}),{mediaId:M,alt:'Example',caption:'Caption'});
 assert.equal(imageValue({mediaId:'https://example.com/a.png'}),null);assert.equal(imageValue(null),null);
});
test('a section with zero authored blocks still exposes both public and private collection entries to the owner editor',()=>{
 const d=fixture(),groups=sectionCollections(d,S);
 assert.equal(d.nodes.length,0);assert.equal(groups.length,1);assert.equal(groups[0].items.length,2);
 assert.equal(groups[0].items[1].ownerVisibility,'draft_only');assert.equal(itemTitle(groups[0].items[1].fields,'Untitled'),'Private title');
 assert.equal(sectionCollections(d,H).length,0);
});
test('collection without explicit section is assigned only to the first matching built-in section',()=>{
 const d=fixture();delete d.collectionDefinitions[0].sectionId;
 d.sections.push(newEditorSection('projects',id(9),d.sections));
 assert.equal(sectionCollections(d,S).length,1);assert.equal(sectionCollections(d,id(9)).length,0);
});
test('existing workspace persists typed field and gallery edits without changing item visibility or approval metadata',()=>{
 const d=fixture();const next=applyCanvasCommand(d,{type:'setItemField',collectionId:'projects',contentId:PUB,fieldId:'technologies',value:['TypeScript','MongoDB']});
 const edited=applyCanvasCommand(next,{type:'setItemField',collectionId:'projects',contentId:PUB,fieldId:'gallery',value:[{mediaId:M,alt:'New alt'}]});
 const saved=mergeEditorWorkspace(d,{schemaVersion:1,sections:edited.sections,nodes:edited.nodes,contentCollections:edited.contentCollections,mediaRefs:edited.mediaRefs},date);
 const entry=saved.contentCollections[0].items[0];assert.deepEqual(entry.fields.technologies,['TypeScript','MongoDB']);
 assert.deepEqual(entry.fields.gallery,[{mediaId:M,alt:'New alt'}]);assert.deepEqual(entry.publicFieldIds,d.contentCollections[0].items[0].publicFieldIds);
 assert.equal(entry.ownerVisibility,'public_candidate');assert.equal(canonicalJson(saved.contentCollections[0].items[1]),canonicalJson(d.contentCollections[0].items[1]));
});
test('saved preview fallback includes only public candidates and approved image fields',()=>{
 const d=fixture(),compiled=compileComposition(d,{purpose:'owner-preview',approvedMediaIds:new Set([M])});
 assert.ok(compiled.plan);const groups=previewCollectionSections(d,compiled.plan!,new Set([M]));
 const p=groups.find(x=>x.sectionId===S)!;assert.equal(p.items.length,1);
 assert.deepEqual(p.items[0],{id:PUB,title:'Public title',summary:'Published summary',image:{mediaId:M,alt:'Approved image'}});
 assert.ok(!JSON.stringify(groups).includes('Private title'));assert.ok(!JSON.stringify(groups).includes('Private role'));
 assert.equal(previewCollectionSections(d,compiled.plan!,new Set()).find(x=>x.sectionId===S)!.items[0].image,undefined);
});
test('saved preview fallback does not add duplicate generated entries to an authored section',()=>{
 const d=applyCanvasCommand(fixture(),{type:'insert',nodeId:id(10),sectionId:S,componentType:'text'});
 const result=compileComposition(d,{purpose:'owner-preview',approvedMediaIds:new Set([M])});assert.ok(result.plan);
 assert.equal(previewCollectionSections(d,result.plan!,new Set([M])).some(x=>x.sectionId===S),false);
});
