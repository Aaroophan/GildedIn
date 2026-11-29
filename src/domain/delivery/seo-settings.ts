/** Bounded, private, draft-only SEO preferences. Publication freezes the selected values.
 * Indexing is explicitly opt-in; robots never grants access or bypasses live policy. */
import {shape,ensureJson} from '../content/strict.ts';
import {contentIssue} from '../content/errors.ts';
export interface OwnerSeoSettings {indexingEnabled:boolean;title?:string;description?:string;}
function clean(value:unknown,path:string,max:number):string|undefined{
  if(value===undefined)return undefined;
  if(typeof value!=='string'||value.length>max||/[<>\u0000-\u001f\u007f]/u.test(value))
    return contentIssue(path,'unsafe_seo_text','Use bounded plain text without markup or control characters.');
  const text=value.trim();return text||undefined;
}
export function parseOwnerSeo(value:unknown):OwnerSeoSettings{
  ensureJson(value,'seo',2,2048);
  const o=shape(value,['indexingEnabled','title','description'],'seo');
  if(typeof o.indexingEnabled!=='boolean')return contentIssue('seo.indexingEnabled','invalid_boolean',
    'Specify true or false explicitly for search-engine indexing.');
  const title=clean(o.title,'seo.title',160),description=clean(o.description,'seo.description',300);
  return {indexingEnabled:o.indexingEnabled,...(title?{title}:{}),...(description?{description}:{})};
}
export function readOwnerSeo(value:unknown):OwnerSeoSettings{
  // Previously stored / legacy private settings may have unrelated keys. Ignore
  // unknown values without ever serializing or trusting them; only the explicit
  // write endpoint uses the strict, no-extra-keys parseOwnerSeo contract.
  if(!value||typeof value!=='object'||Array.isArray(value)||Object.getPrototypeOf(value)!==Object.prototype)
    return {indexingEnabled:false};
  const record=value as Record<string,unknown>;
  const permitted=(key:'title'|'description',max:number)=>{
    const v=record[key];return typeof v==='string'&&v.length<=max&&v.trim()&&
      !/[<>\u0000-\u001f\u007f]/u.test(v)?v.trim():undefined;
  };
  const title=permitted('title',160),description=permitted('description',300);
  return {indexingEnabled:record.indexingEnabled===true,
    ...(title?{title}:{}),...(description?{description}:{})};
}
