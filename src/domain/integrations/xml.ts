/** Minimal closed-vocabulary RSS 2 / Atom parser. No DOM, DTD, external entities or HTML execution.
 * Reject malformed XML rather than guessing unknown encodings or recovering arbitrary markup. */
import {IntegrationDenied,MAX_ARTICLES,cleanPreviewText,parsePreview,safeExternalUrl} from './feed.ts';
import type {ArticlePreview} from './feed.ts';
const MAX_XML_BYTES=128*1024,MAX_ELEMENTS=2500,MAX_DEPTH=32;
/** Stable opaque, non-authentication feed identity; four independent FNV64 lanes. */
function itemFingerprint(value:string):string{
  const bytes=new TextEncoder().encode(value);const mask=(1n<<64n)-1n;
  return [0x84222325cbf29cen,0x9e3779b97f4a7c15n,0xd6e8feb86659fd93n,0xa0761d6478bd642fn]
    .map(seed=>{let v=seed;for(const b of bytes)v=((v^BigInt(b))*0x100000001b3n)&mask;
      return v.toString(16).padStart(16,'0');}).join('');
}
type XmlNode={tag:string;attrs:Record<string,string>;text:string;children:XmlNode[]};
function decodeEntities(value:string):string{
  return value.replace(/&([^;\s]{1,20});/g,(_all,entity:string)=>{
    const named:Record<string,string>={amp:'&',lt:'<',gt:'>',quot:'"',apos:"'"};
    if(Object.hasOwn(named,entity))return named[entity];
    if(/^#(?:[0-9]{1,7}|x[0-9a-fA-F]{1,6})$/.test(entity)){
      const cp=entity[1]==='x'?parseInt(entity.slice(2),16):parseInt(entity.slice(1),10);
      if(cp>=32&&cp<=0x10ffff&&!(cp>=0xd800&&cp<=0xdfff)&&cp!==127)return String.fromCodePoint(cp);
    }
    throw new IntegrationDenied('REMOTE_UNAVAILABLE');
  });
}
function parseAttrs(input:string):Record<string,string>{
  const attrs:Record<string,string>=Object.create(null);let rest=input.trim();
  while(rest){
    const match=/^([A-Za-z_:][\w.:-]*)\s*=\s*(["'])(.*?)\2\s*/s.exec(rest);
    if(!match||Object.hasOwn(attrs,match[1]))throw new IntegrationDenied('REMOTE_UNAVAILABLE');
    attrs[match[1].toLowerCase()]=decodeEntities(match[3]);rest=rest.slice(match[0].length);
  }
  return attrs;
}
function parseXml(xml:string):XmlNode{
  if(new TextEncoder().encode(xml).byteLength>MAX_XML_BYTES||/<!\s*(doctype|entity)/i.test(xml))throw new IntegrationDenied('REMOTE_UNAVAILABLE');
  const root:XmlNode={tag:'_root',attrs:{},text:'',children:[]};const stack=[root];
  let i=0,count=0;
  while(i<xml.length){
    const next=xml.indexOf('<',i);
    if(next<0){stack[stack.length-1].text+=decodeEntities(xml.slice(i));break;}
    if(next>i)stack[stack.length-1].text+=decodeEntities(xml.slice(i,next));
    if(xml.startsWith('<!--',next)){
      const end=xml.indexOf('-->',next+4);if(end<0)throw new IntegrationDenied('REMOTE_UNAVAILABLE');i=end+3;continue;
    }
    if(xml.startsWith('<![CDATA[',next)){
      const end=xml.indexOf(']]>',next+9);if(end<0)throw new IntegrationDenied('REMOTE_UNAVAILABLE');
      stack[stack.length-1].text+=xml.slice(next+9,end);i=end+3;continue;
    }
    if(xml.startsWith('<?',next)){
      const end=xml.indexOf('?>',next+2);if(end<0)throw new IntegrationDenied('REMOTE_UNAVAILABLE');
      if(next!==0&&!/^<\?xml\s/i.test(xml.slice(next,next+12)))throw new IntegrationDenied('REMOTE_UNAVAILABLE');
      i=end+2;continue;
    }
    let end=next+1,quote='';
    for(;end<xml.length;end++){
      const c=xml[end];if(quote){if(c===quote)quote='';}else if(c==='"'||c==="'")quote=c;
      else if(c==='>')break;
    }
    if(end===xml.length)throw new IntegrationDenied('REMOTE_UNAVAILABLE');
    const inner=xml.slice(next+1,end).trim();i=end+1;
    if(inner.startsWith('!'))throw new IntegrationDenied('REMOTE_UNAVAILABLE');
    if(inner.startsWith('/')){
      const tag=inner.slice(1).trim().toLowerCase();
      if(stack.length===1||stack[stack.length-1].tag!==tag)throw new IntegrationDenied('REMOTE_UNAVAILABLE');
      stack.pop();continue;
    }
    const self=inner.endsWith('/'),content=self?inner.slice(0,-1).trim():inner;
    const match=/^([A-Za-z_:][\w.:-]*)(?:\s+([\s\S]*))?$/.exec(content);
    if(!match||++count>MAX_ELEMENTS||stack.length>MAX_DEPTH)throw new IntegrationDenied('REMOTE_UNAVAILABLE');
    const node:XmlNode={tag:match[1].toLowerCase(),attrs:parseAttrs(match[2]??''),text:'',children:[]};
    stack[stack.length-1].children.push(node);if(!self)stack.push(node);
  }
  if(stack.length!==1||root.children.length!==1)throw new IntegrationDenied('REMOTE_UNAVAILABLE');
  return root.children[0];
}
function direct(node:XmlNode,tag:string):XmlNode|undefined{return node.children.find(x=>x.tag===tag);}
function getText(node:XmlNode|undefined):string{
  if(!node)return '';
  return [node.text,...node.children.map(getText)].join(' ');
}
function sourceName(url:string){return new URL(url).hostname.slice(0,80);}
/** Exact output is bounded. No remote image URL is fetched or included as a trusted media asset. */
export function parseArticleFeed(raw:Uint8Array|string,sourceUrl:string):ArticlePreview[]{
  const xml=typeof raw==='string'?raw:new TextDecoder('utf-8',{fatal:true}).decode(raw);
  const tree=parseXml(xml),rss=tree.tag==='rss'||tree.tag==='rdf:rdf',atom=tree.tag==='feed';
  if(!rss&&!atom)throw new IntegrationDenied('REMOTE_UNAVAILABLE');
  const container=rss?(direct(tree,'channel')??tree):tree;
  const nodes=container.children.filter(n=>n.tag===(rss?'item':'entry')).slice(0,MAX_ARTICLES+1);
  if(nodes.length>MAX_ARTICLES)nodes.length=MAX_ARTICLES;
  const previews:ArticlePreview[]=[],seen=new Set<string>();
  for(const node of nodes){
    try{
      const link=atom?node.children.find(x=>x.tag==='link'&&(!x.attrs.rel||x.attrs.rel==='alternate'))?.attrs.href:
        getText(direct(node,'link'));
      const canonicalUrl=safeExternalUrl(link);
      if(seen.has(canonicalUrl))continue;
      const title=cleanPreviewText(getText(direct(node,'title')),160);
      const excerpt=cleanPreviewText(getText(direct(node,atom?'summary':'description')),500);
      if(!title)continue;
      const rawDate=getText(direct(node,atom?'published':'pubdate'))||getText(direct(node,'updated'));
      const millis=rawDate?Date.parse(rawDate):NaN;
      const publishedAt=Number.isFinite(millis)&&millis>=0&&millis<=Date.now()+86400000?
        new Date(millis).toISOString():undefined;
      const p=parsePreview({externalId:itemFingerprint(canonicalUrl),
        title,excerpt,canonicalUrl,sourceLabel:sourceName(sourceUrl),...(publishedAt?{publishedAt}:{})});
      seen.add(canonicalUrl);previews.push(p);
    }catch{ /* Invalid article is dropped, never converted into trusted preview. */ }
  }
  return previews;
}
