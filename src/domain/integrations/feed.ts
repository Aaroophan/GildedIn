/** Bounded external article contracts. These are never remote article bodies or permissions. */
import {parseContentId} from '../../shared/domain/identifiers.ts';
import {canonicalJson} from '../../shared/domain/limits.ts';

export class IntegrationDenied extends Error {
  readonly code:'INVALID_INPUT'|'CONFLICT'|'NOT_FOUND'|'REMOTE_UNAVAILABLE'|'SYNC_DISABLED'|'SYNC_BUSY'|'SYNC_THROTTLED'|'UNAVAILABLE';
  constructor(code:'INVALID_INPUT'|'CONFLICT'|'NOT_FOUND'|'REMOTE_UNAVAILABLE'|'SYNC_DISABLED'|
    'SYNC_BUSY'|'SYNC_THROTTLED'|'UNAVAILABLE'='INVALID_INPUT'){
    super(code);this.code=code;this.name='IntegrationDenied';
  }
}
export interface FeedSource {kind:'rss_url'|'medium_username';configuredSource:string;enabled:boolean;}
export interface ArticlePreview {externalId:string;title:string;excerpt:string;canonicalUrl:string;
  publishedAt?:string;sourceLabel:string;}
export interface SelectedArticle extends ArticlePreview {contentId:string;source:'feed'|'manual';
  visible:boolean;searchEligible:boolean;}
export interface FeedReview {revision:number;clientMutationId:string;articles:SelectedArticle[];}
export interface GitHubPublicPreview {repoKey:string;title:string;description:string;language?:string;
  canonicalUrl:string;fetchedAt:string;}
export const MAX_ARTICLES=20;
const plain=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&
  !Array.isArray(v)&&Object.getPrototypeOf(v)===Object.prototype;
function obj(v:unknown,keys:readonly string[]):Record<string,unknown>{
  if(!plain(v)||Object.keys(v).some(k=>!keys.includes(k)||k.startsWith('$')))throw new IntegrationDenied();
  return v;
}
function str(v:unknown,max:number,allowEmpty=false):string{
  if(typeof v!=='string'||v.length>max||(!allowEmpty&&!v.trim())||
    /[\u0000-\u001f\u007f]/.test(v))throw new IntegrationDenied();
  return v.trim();
}
export function safeExternalUrl(raw:unknown):string{
  const value=str(raw,2048);let url:URL;
  try{url=new URL(value);}catch{throw new IntegrationDenied();}
  if(url.protocol!=='https:'||url.username||url.password||url.port||url.hash||
    !url.hostname||url.hostname.length>253||url.hostname.endsWith('.')||
    !/^[a-z0-9.-]+$/.test(url.hostname)||!url.hostname.includes('.')||
    /(^|\.)(localhost|local|internal|test|invalid|example)$/.test(url.hostname)||
    /^\d+(?:\.\d+){3}$/.test(url.hostname)||url.hostname.includes('..')||
    url.hostname.split('.').some(label=>!label||label.length>63||label.startsWith('-')||label.endsWith('-'))||
    url.search.length>1024)throw new IntegrationDenied();
  return url.href;
}
export function parseFeedSource(raw:unknown):FeedSource{
  const r=obj(raw,['kind','configuredSource','enabled']);
  if(typeof r.enabled!=='boolean')throw new IntegrationDenied();
  if(r.kind==='rss_url')return {kind:'rss_url',configuredSource:safeExternalUrl(r.configuredSource),enabled:r.enabled};
  if(r.kind==='medium_username'){
    const name=str(r.configuredSource,60);
    if(!/^[A-Za-z0-9][A-Za-z0-9_-]{1,49}$/.test(name))throw new IntegrationDenied();
    return {kind:'medium_username',configuredSource:name,enabled:r.enabled};
  }
  throw new IntegrationDenied();
}
/** A Medium identity is NOT evidence of account ownership; it is only a public feed URL hint. */
export function feedUrl(source:FeedSource):string{
  return source.kind==='medium_username'?`https://medium.com/feed/@${source.configuredSource}`:
    safeExternalUrl(source.configuredSource);
}
export function cleanPreviewText(value:unknown,max:number):string{
  if(typeof value!=='string')return '';
  // Remote markup is inert text. Remove dangerous element bodies, ALL remaining tags, control chars.
  const clean=value.replace(/<(script|style|iframe|svg|object|template)\b[^>]*>[\s\S]*?<\/\1\s*>/gi,' ')
    .replace(/<[^>]*>/g,' ').replace(/[\u0000-\u001f\u007f]/g,' ')
    .replace(/\s+/g,' ').trim();
  return clean.slice(0,max);
}
export function parsePreview(raw:unknown):ArticlePreview{
  const r=obj(raw,['externalId','title','excerpt','canonicalUrl','publishedAt','sourceLabel']);
  const externalId=str(r.externalId,64);
  if(!/^[a-f0-9]{64}$/.test(externalId))throw new IntegrationDenied();
  const title=str(r.title,160),excerpt=str(r.excerpt,500,true);
  const canonicalUrl=safeExternalUrl(r.canonicalUrl),sourceLabel=str(r.sourceLabel,80);
  let publishedAt:string|undefined;
  if(r.publishedAt!==undefined){
    const d=str(r.publishedAt,35);if(!/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,3})?Z$/.test(d)||
      !Number.isFinite(Date.parse(d)))throw new IntegrationDenied();publishedAt=new Date(d).toISOString();
  }
  return {externalId,title,excerpt,canonicalUrl,sourceLabel,...(publishedAt?{publishedAt}:{})};
}
export function parseSelectedArticle(raw:unknown):SelectedArticle{
  const r=obj(raw,['contentId','externalId','title','excerpt','canonicalUrl','publishedAt','sourceLabel','source','visible','searchEligible']);
  let contentId:string;try{contentId=parseContentId(r.contentId);}catch{throw new IntegrationDenied();}
  if(r.source!=='feed'&&r.source!=='manual'||typeof r.visible!=='boolean'||typeof r.searchEligible!=='boolean')
    throw new IntegrationDenied();
  const p=parsePreview({externalId:r.externalId,title:r.title,excerpt:r.excerpt,
    canonicalUrl:r.canonicalUrl,sourceLabel:r.sourceLabel,
    ...(r.publishedAt===undefined?{}:{publishedAt:r.publishedAt})});
  if(r.source==='manual'&&p.sourceLabel.length>80)throw new IntegrationDenied();
  return {...p,contentId,source:r.source,visible:r.visible,searchEligible:r.searchEligible};
}
export function parseSelectedArticles(raw:unknown):SelectedArticle[]{
  if(!Array.isArray(raw)||raw.length>MAX_ARTICLES)throw new IntegrationDenied();
  const articles=raw.map(parseSelectedArticle),ids=new Set<string>(),urls=new Set<string>();
  for(const a of articles){if(ids.has(a.contentId)||urls.has(a.canonicalUrl))throw new IntegrationDenied();
    ids.add(a.contentId);urls.add(a.canonicalUrl);}
  if(BufferlessBytes(canonicalJson(articles))>24_000)throw new IntegrationDenied();
  return articles;
}
/** UTF-8 count without Buffer, for portable publication/domain use. */
function BufferlessBytes(v:string):number{return new TextEncoder().encode(v).byteLength;}
export function parseReview(raw:unknown):FeedReview{
  const r=obj(raw,['revision','clientMutationId','articles']);
  if(!Number.isSafeInteger(r.revision)||(r.revision as number)<0||
    typeof r.clientMutationId!=='string'||!/^[a-zA-Z0-9_-]{8,96}$/.test(r.clientMutationId))throw new IntegrationDenied();
  return {revision:r.revision as number,clientMutationId:r.clientMutationId,articles:parseSelectedArticles(r.articles)};
}
export function parseGithubRepo(raw:unknown):{owner:string;repo:string;repoKey:string;canonicalUrl:string}{
  const url=safeExternalUrl(raw),u=new URL(url);
  if(u.hostname!=='github.com'||u.search||u.hash)throw new IntegrationDenied();
  const segments=u.pathname.split('/').filter(Boolean);
  if(segments.length!==2||!segments.every(v=>/^[A-Za-z0-9_.-]{1,100}$/.test(v)&&v!=='.'&&v!=='..')||
    segments[0].startsWith('-')||segments[1].startsWith('-'))throw new IntegrationDenied();
  const owner=segments[0],repo=segments[1].replace(/\.git$/i,'');
  if(!repo||repo.length>100)throw new IntegrationDenied();
  return {owner,repo,repoKey:`${owner.toLowerCase()}/${repo.toLowerCase()}`,
    canonicalUrl:`https://github.com/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`};
}
export function parseGithubSnapshots(raw:unknown):GitHubPublicPreview[]{
  if(!Array.isArray(raw)||raw.length>10)throw new IntegrationDenied();
  const found=new Set<string>();
  return raw.map(value=>{
    const r=obj(value,['repoKey','title','description','language','canonicalUrl','fetchedAt']);
    const repo=parseGithubRepo(r.canonicalUrl);
    if(repo.repoKey!==r.repoKey||found.has(repo.repoKey))throw new IntegrationDenied();
    found.add(repo.repoKey);
    const title=str(r.title,100),description=str(r.description,400,true);
    const fetchedAt=str(r.fetchedAt,35);
    if(!Number.isFinite(Date.parse(fetchedAt)))throw new IntegrationDenied();
    return {repoKey:repo.repoKey,title,description,canonicalUrl:repo.canonicalUrl,
      fetchedAt,...(r.language===undefined?{}:{language:str(r.language,50,true)})};
  });
}
export function parseGithubMetadata(raw:unknown,repo:ReturnType<typeof parseGithubRepo>,at:string):GitHubPublicPreview{
  if(!plain(raw)||raw.private!==false||raw.archived===true||
    typeof raw.full_name!=='string'||raw.full_name.toLowerCase()!==repo.repoKey||
    typeof raw.html_url!=='string'||safeExternalUrl(raw.html_url).replace(/\/$/,'')!==repo.canonicalUrl)
    throw new IntegrationDenied('REMOTE_UNAVAILABLE');
  return {repoKey:repo.repoKey,title:cleanPreviewText(raw.name,100)||repo.repo,
    description:cleanPreviewText(raw.description,400),
    ...(typeof raw.language==='string'?{language:cleanPreviewText(raw.language,50)}:{}),
    canonicalUrl:repo.canonicalUrl,fetchedAt:at};
}
export function parseEmbed(raw:unknown):{kind:'youtube';embedUrl:string;fallbackUrl:string;title:string}{
  const r=obj(raw,['url','title']),url=safeExternalUrl(r.url),u=new URL(url);
  let video='';if(u.hostname==='www.youtube.com'||u.hostname==='youtube.com'){
    if(u.pathname==='/watch')video=u.searchParams.get('v')??'';
    else if(u.pathname.startsWith('/embed/'))video=u.pathname.slice(7);
  }else if(u.hostname==='youtu.be')video=u.pathname.slice(1);
  if(!/^[A-Za-z0-9_-]{11}$/.test(video))throw new IntegrationDenied();
  return {kind:'youtube',embedUrl:`https://www.youtube-nocookie.com/embed/${video}`,
    fallbackUrl:`https://www.youtube.com/watch?v=${video}`,title:str(r.title,120)};
}
