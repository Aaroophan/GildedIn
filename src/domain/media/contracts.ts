/** Issue 12: pure, framework-neutral media admission, accessibility and delivery contracts. */
import {PRODUCT_LIMITS} from '../../shared/domain/limits.ts';

export type MediaErrorCode='MEDIA_INVALID'|'MEDIA_FILE_LIMIT'|'MEDIA_QUOTA'|'MEDIA_GLOBAL_CAP'|
  'MEDIA_UNAVAILABLE'|'MEDIA_NOT_FOUND'|'MEDIA_CONFLICT'|'MEDIA_IN_USE'|'MEDIA_UNSAFE'|'MEDIA_AUTH_REQUIRED';
export class MediaDenied extends Error {
  readonly code:MediaErrorCode;
  constructor(code:MediaErrorCode){super('The media operation could not be completed.');this.code=code;this.name='MediaDenied';}
}
export type MediaKind='image'|'resume_pdf';
export type ProposedMime='image/png'|'image/jpeg'|'image/webp'|'application/pdf';
export interface MediaIntent {readonly name:string;readonly kind:MediaKind;readonly mimeType:ProposedMime;readonly bytes:number;}
export interface ImageSettings {readonly altText:string;readonly decorative:boolean;
  readonly focal:{readonly x:number;readonly y:number};readonly crop:'none'|'square'|'wide'|'portrait';}
export interface MediaVariant {readonly kind:'display'|'thumb'|'pdf';readonly bytes:Uint8Array;readonly mimeType:string;}
export interface VerifiedMedia {readonly verifiedMimeType:string;readonly originalBytes:number;
  readonly image?:{width:number;height:number;orientationApplied:boolean};
  readonly pdf?:{parseOk:boolean;pageCount?:number;aiExtractionAllowed:false};
  readonly variants:readonly MediaVariant[];}
export interface MediaProcessor {normalize(kind:MediaKind,proposedMime:string,bytes:Uint8Array):Promise<VerifiedMedia>;}
export interface PrivateObjectStore {
  put(key:string,bytes:Uint8Array):Promise<void>;
  get(key:string,maxBytes:number):Promise<Uint8Array|null>;
  delete(key:string):Promise<void>;
}
export const MEDIA_INTENT_TTL_MS=15*60*1000;
/** Reserve headroom for original, private staging duplicate, and bounded derivatives. */
export function reservedPhysicalBytes(kind:MediaKind,bytes:number):number {
  if(!Number.isSafeInteger(bytes)||bytes<1||bytes>(kind==='image'?PRODUCT_LIMITS.imageBytes:PRODUCT_LIMITS.pdfBytes))
    throw new MediaDenied('MEDIA_FILE_LIMIT');
  return kind==='image'?bytes*8+131072:bytes*2+65536;
}
export function parseMediaIntent(raw:unknown):MediaIntent {
  if(!raw||typeof raw!=='object'||Array.isArray(raw)||Object.getPrototypeOf(raw)!==Object.prototype)
    throw new MediaDenied('MEDIA_INVALID');
  const v=raw as Record<string,unknown>;
  if(Object.keys(v).sort().join('|')!=='bytes|mimeType|name'||
    typeof v.mimeType!=='string'||typeof v.name!=='string'||typeof v.bytes!=='number')
    throw new MediaDenied('MEDIA_INVALID');
  if(!['image/png','image/jpeg','image/webp','application/pdf'].includes(v.mimeType))
    throw new MediaDenied('MEDIA_UNSAFE');
  const name=v.name;
  if(name.trim()!==name||name.length<1||name.length>160||/[\\/\u0000-\u001f\u007f<>:"|?*]/.test(name)||
    name==='.'||name==='..'||name.startsWith('.'))throw new MediaDenied('MEDIA_INVALID');
  const ext=name.toLowerCase().split('.').at(-1);
  const byMime:Record<string,string[]>={'image/png':['png'],'image/jpeg':['jpg','jpeg'],
    'image/webp':['webp'],'application/pdf':['pdf']};
  if(!byMime[v.mimeType].includes(ext??''))throw new MediaDenied('MEDIA_INVALID');
  const kind:MediaKind=v.mimeType==='application/pdf'?'resume_pdf':'image';
  reservedPhysicalBytes(kind,v.bytes);
  return {name,kind,mimeType:v.mimeType as ProposedMime,bytes:v.bytes};
}
export function parseImageSettings(raw:unknown):ImageSettings {
  if(!raw||typeof raw!=='object'||Array.isArray(raw)||Object.getPrototypeOf(raw)!==Object.prototype)
    throw new MediaDenied('MEDIA_INVALID');
  const r=raw as Record<string,unknown>;
  if(Object.keys(r).sort().join('|')!=='altText|crop|decorative|focal')throw new MediaDenied('MEDIA_INVALID');
  if(typeof r.decorative!=='boolean'||typeof r.altText!=='string'||r.altText.length>300||
    /[\u0000-\u001f\u007f]/.test(r.altText)||
    (!r.decorative&&r.altText.trim().length<1)||
    !['none','square','wide','portrait'].includes(r.crop as string)||
    !r.focal||typeof r.focal!=='object'||Array.isArray(r.focal)||
    Object.keys(r.focal).sort().join('|')!=='x|y')throw new MediaDenied('MEDIA_INVALID');
  const {x,y}=r.focal as Record<string,unknown>;
  if(typeof x!=='number'||typeof y!=='number'||!Number.isFinite(x)||!Number.isFinite(y)||
    x<0||x>1||y<0||y>1)throw new MediaDenied('MEDIA_INVALID');
  return {altText:r.decorative?'':r.altText.trim(),decorative:r.decorative,focal:{x,y},
    crop:r.crop as ImageSettings['crop']};
}
/** Parse at every delivery path: never deliver provider paths or raw original bytes. */
export function safePrivateMediaKey(key:unknown):string {
  if(typeof key!=='string'||! /^(?:staging\/[0-9a-f-]{36}|media\/[0-9a-f-]{36}\/(?:original|display|thumb|pdf))$/.test(key))
    throw new MediaDenied('MEDIA_UNSAFE');
  return key;
}
export function safeMediaResponseHeaders(mime:string,disposition:'inline'|'attachment',publicAccess=false):Record<string,string>{
  if(!['image/webp','image/png','application/pdf'].includes(mime))throw new MediaDenied('MEDIA_UNSAFE');
  // Until a cross-origin isolated PDF viewer is proven, private PDF is download-only.
  if(mime==='application/pdf')disposition='attachment';
  return {'Content-Type':mime,'Content-Disposition':`${disposition}; filename="${mime==='application/pdf'?'resume.pdf':'image.webp'}"`,
    'Cache-Control':publicAccess?'no-store':'private, no-store, max-age=0',
    'X-Content-Type-Options':'nosniff','X-Frame-Options':'DENY',
    'Content-Security-Policy':"default-src 'none'; sandbox; frame-ancestors 'none'; object-src 'none'",
    'Cross-Origin-Resource-Policy':'same-origin','Referrer-Policy':'no-referrer',
    'X-Robots-Tag':'noindex, nofollow, noarchive','Vary':'Cookie, Host, Origin'};
}
/** Conservative PDF pre-screen. This is NOT an antivirus or complete structural parser. */
export function conservativePdfScreen(bytes:Uint8Array):void {
  if(bytes.byteLength<90||bytes.byteLength>PRODUCT_LIMITS.pdfBytes)throw new MediaDenied('MEDIA_UNSAFE');
  const text=new TextDecoder('latin1').decode(bytes);
  if(!/^%PDF-1\.[0-7][\r\n]/.test(text.slice(0,12))||
    !/%%EOF\s*$/.test(text.slice(-64)))throw new MediaDenied('MEDIA_UNSAFE');
  // No hidden object streams, encrypted payload, active actions, JavaScript, attachments or name escapes.
  if(!/\bxref\b/.test(text)||!/\btrailer\b/.test(text)||!/\bstartxref\b/.test(text)||
     !/\/Type\s*\/Catalog\b/.test(text)||!/\/Type\s*\/Pages\b/.test(text)||
     /\/(?:JS|JavaScript|OpenAction|AA|Launch|EmbeddedFile|EmbeddedFiles|RichMedia|XFA|AcroForm|ObjStm|Encrypt|URI|GoToR|SubmitForm|ImportData)\b/i.test(text)||
     /\/[A-Za-z0-9_]*#[0-9a-f]{2}/i.test(text)||/[\u0000\u0001]/.test(text.slice(0,10)))
    throw new MediaDenied('MEDIA_UNSAFE');
}
