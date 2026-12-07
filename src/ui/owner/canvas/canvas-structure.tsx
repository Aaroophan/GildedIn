'use client';
import {useRef,useState} from 'react';
import {SECTION_TYPES} from '../../../domain/content/types.ts';
import type {ComponentType,VisualNode} from '../../../domain/composition/types.ts';
import {COMPONENT_TYPES} from '../../../domain/composition/registry.ts';
import {newEditorSection} from '../../../domain/editor/commands.ts';
import type {StructureView} from './contracts.ts';
const catalog:Readonly<Record<ComponentType,string>>={
  heading:'Heading',text:'Text',button:'Button',link:'Link',image:'Image',container:'Container',group:'Group',grid:'Grid',
  card:'Card',repeater:'Collection cards',gallery:'Gallery',tabs:'Tabs',accordion:'Accordion',carousel:'Carousel',
  timeline:'Timeline',contactForm:'Contact form',comparisonTable:'Comparison table'};
function depth(node:VisualNode,nodes:VisualNode[]):number{
  let parent=node.parentNodeId,count=0;const seen=new Set<string>();
  while(parent&&!seen.has(parent)&&count<3){seen.add(parent);count++;
    parent=nodes.find(n=>n.nodeId===parent)?.parentNodeId;}
  return count;
}
export default function CanvasStructure(view:StructureView){
  const [newSectionType,setSectionType]=useState<typeof SECTION_TYPES[number]>('about');
  const [search,setSearch]=useState('');
  // Ephemeral native drag fallback; persisted ordering is a validated typed command.
  // Arrow controls remain the equivalent keyboard/touch path.
  const dragging=useRef<{kind:'section';id:string}|null>(null);
  function endDrag(){dragging.current=null;}
  function dropSection(targetId:string){const from=dragging.current;endDrag();
    if(from?.kind==='section'&&from.id!==targetId)view.execute({type:'reorderSection',sectionId:from.id,targetSectionId:targetId});}
  const section=view.activeSection;
  const layers=view.nodes.filter(n=>n.sectionId===section.sectionId).sort((a,b)=>a.readingOrder-b.readingOrder);
  return <aside className="gi-canvas-side gi-canvas-structure" aria-label="Canvas sections and block library">
    <div className="gi-canvas-tabs" role="tablist" aria-label="Editor structure tabs">
      {(['sections','blocks','collections'] as const).map(tab=><button key={tab} type="button" role="tab"
        aria-selected={view.view===tab} onClick={()=>view.setView(tab)}>{tab==='sections'?'Structure':tab==='blocks'?'Blocks':'Content'}</button>)}
    </div>
    {view.view==='sections'?<div className="gi-canvas-panel-body">
      <h2>Sections</h2><p className="gi-canvas-help">Hero always stays first. Drag optional rows, or use the arrow buttons on keyboard and touch. Changes remain private until saved.</p>
      <ol className="gi-canvas-section-list">{view.doc.sections.map((s,index)=>
        <li key={s.sectionId} className={s.sectionId===section.sectionId?'gi-active-section':''}
          draggable={index>0} onDragStart={e=>{if(index===0){e.preventDefault();return;}
            dragging.current={kind:'section',id:s.sectionId};e.dataTransfer.effectAllowed='move';
            e.dataTransfer.setData('text/plain','GildedIn internal section order');}}
          onDragOver={e=>{if(dragging.current?.kind==='section'){e.preventDefault();e.dataTransfer.dropEffect='move';}}}
          onDrop={e=>{e.preventDefault();dropSection(s.sectionId);}} onDragEnd={endDrag}>
          <button type="button" aria-current={s.sectionId===section.sectionId?'true':undefined}
            onClick={()=>view.setActiveSection(s.sectionId)}>{s.title||s.type}
            <small>{s.type}{s.visible?'':' · hidden'}</small></button>
          <span className="gi-canvas-inline-actions"><button type="button" title={`Move ${s.title} up`} aria-label={`Move ${s.title} up`}
            disabled={index<=1} onClick={()=>view.execute({type:'moveSection',sectionId:s.sectionId,step:-1})}>↑</button>
            <button type="button" title={`Move ${s.title} down`} aria-label={`Move ${s.title} down`}
              disabled={index===0||index===view.doc.sections.length-1}
              onClick={()=>view.execute({type:'moveSection',sectionId:s.sectionId,step:1})}>↓</button></span>
        </li>)}</ol>
      <div className="gi-canvas-add-row"><label htmlFor="gi-new-section">Add optional section</label>
        <select id="gi-new-section" value={newSectionType} onChange={e=>setSectionType(e.target.value as typeof SECTION_TYPES[number])}>
          {SECTION_TYPES.filter(x=>x!=='hero'&&x!=='custom').map(type=><option key={type} value={type}>{type}</option>)}
        </select><button type="button" onClick={()=>{const s=newEditorSection(newSectionType,crypto.randomUUID(),view.doc.sections);
          if(view.execute({type:'addSection',section:s}))view.setActiveSection(s.sectionId);}}>Add section</button></div>
      <hr/><div className="gi-canvas-layers-heading"><h2>Layers</h2><span>{view.nodes.length}/20 blocks</span></div>
      <p className="gi-canvas-help">Click, Shift-click, or use the checkbox to select more than one layer.</p>
      {layers.length?<ul className="gi-canvas-layers">{layers.map(node=>
        <li key={node.nodeId} style={{paddingLeft:`${depth(node,view.nodes)*12}px`}}>
          <label className={view.selectedIds.includes(node.nodeId)?'gi-canvas-layer gi-layer-selected':'gi-canvas-layer'}>
            <input type="checkbox" checked={view.selectedIds.includes(node.nodeId)}
              onChange={()=>view.select(node.nodeId,true)} aria-label={`Select ${node.componentType} layer`}/>
            <button type="button" aria-current={view.selectedIds.includes(node.nodeId)?'true':undefined}
              onClick={e=>view.select(node.nodeId,e.shiftKey||e.ctrlKey||e.metaKey)}>
              <strong>{node.componentType}</strong><small>Order {node.readingOrder+1}{node.locked?' · locked':''}
                {node.visibilityByBreakpoint?.[view.breakpoint]===false?' · hidden':''}</small></button>
            <button type="button" aria-label={`${node.locked?'Unlock':'Lock'} ${node.componentType}`}
              onClick={()=>view.execute({type:'lock',nodeId:node.nodeId,locked:!node.locked})}>
              {node.locked?'🔒':'◇'}</button>
          </label></li>)}</ul>:<p className="gi-canvas-help">No authored blocks. Add one from Blocks.</p>}
    </div>:null}
    {view.view==='blocks'?<div className="gi-canvas-panel-body">
      <h2>Safe blocks</h2><p className="gi-canvas-help">New blocks default to Auto layout. All nested authored blocks count toward 20. <a href="/dashboard/tools/media">Manage your private media</a>.</p>
      <label className="gi-canvas-filter">Find block<input type="search" placeholder="Heading, card, grid…" value={search}
        onChange={e=>setSearch(e.target.value)}/></label>
      <div className="gi-canvas-blocks">{COMPONENT_TYPES.filter(t=>catalog[t].toLowerCase().includes(search.trim().toLowerCase())).map(type=>{
        const missingMedia=type==='image'&&view.doc.mediaRefs.length===0;
        const missingCollection=['repeater','timeline'].includes(type)&&!view.doc.contentCollections.length;
        const unavailable=missingMedia||missingCollection||view.nodes.length>=20;
        return <button key={type} type="button" disabled={unavailable} onClick={()=>view.addBlock(type)}
          title={missingMedia?'Choose an approved image in the private media library':missingCollection?'Create a typed collection first':undefined}>
          <span className="gi-canvas-block-symbol" aria-hidden="true">{type==='heading'?'H':type==='text'?'T':type==='grid'?'▦':type==='image'?'▧':'◇'}</span>
          <span>{catalog[type]}{unavailable?<small>{missingMedia?'Media not ready':missingCollection?'Needs collection':'Block limit reached'}</small>:null}</span>
        </button>;
      })}</div>
    </div>:null}
  </aside>;
}
