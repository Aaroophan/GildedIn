/** Bounded, private, draft-only SEO preferences. Publication freezes the selected values.
 * Indexing is explicitly opt-in; robots never grants access or bypasses live policy. */
import {shape,ensureJson} from '../content/strict.ts';
import {contentIssue} from '../content/errors.ts';
import {parsePublicMetrics} from '../engagement/contracts.ts';
import type {PublicStatistic} from '../engagement/contracts.ts';
export interface OwnerSeoSettings {indexingEnabled:boolean;title?:string;description?:string;publicStatsMetrics?:PublicStatistic[];directoryTags?:string[];}
function clean(value:unknown,path:string,max:number):string|undefined{
  if(value===undefined)return undefined;
  if(typeof value!=='string'||value.length>max||/[<>\u0000-\u001f\u007f]/u.test(value))
    return contentIssue(path,'unsafe_seo_text','Use bounded plain text without markup or control characters.');
  const text=value.trim();return text||undefined;
}
export function parseOwnerSeo(value:unknown):OwnerSeoSettings{
  ensureJson(value,'seo',2,2048);
  const o=shape(value,['indexingEnabled','title','description','publicStatsMetrics','directoryTags'],'seo');
  if(typeof o.indexingEnabled!=='boolean')return contentIssue('seo.indexingEnabled','invalid_boolean',
    'Specify true or false explicitly for search-engine indexing.');
  const title=clean(o.title,'seo.title',160),description=clean(o.description,'seo.description',300);
  const publicStatsMetrics=o.publicStatsMetrics===undefined?[]:parsePublicMetrics(o.publicStatsMetrics);
  const directoryTags=parseDirectoryTags(o.directoryTags);
  return {indexingEnabled:o.indexingEnabled,...(title?{title}:{}),...(description?{description}:{}),
    ...(publicStatsMetrics.length?{publicStatsMetrics}:{}),...(directoryTags.length?{directoryTags}:{})};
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
  let directoryTags:string[]=[];
  try{directoryTags=parseDirectoryTags(record.directoryTags);}catch{}
  let publicStatsMetrics:PublicStatistic[]=[];
  try{if(record.publicStatsMetrics!==undefined)publicStatsMetrics=parsePublicMetrics(record.publicStatsMetrics);}catch{}
  return {indexingEnabled:record.indexingEnabled===true,
    ...(title?{title}:{}),...(description?{description}:{}),
    ...(publicStatsMetrics.length?{publicStatsMetrics}:{}),...(directoryTags.length?{directoryTags}:{})};
}

/** Tags are globally discoverable ONLY when explicitly selected in private SEO settings,
 * frozen into a release, and the owner separately opts into the directory. */
export function parseDirectoryTags(raw:unknown):string[]{
  if(raw===undefined)return [];
  if(!Array.isArray(raw)||raw.length>8||raw.some(tag=>typeof tag!=='string'||
    !/^[a-z0-9][a-z0-9 -]{0,28}[a-z0-9]$|^[a-z0-9]$/i.test(tag)))
    return contentIssue('seo.directoryTags','invalid_directory_tags','Use up to eight short plain-text tags.');
  const normalized=raw.map(tag=>(tag as string).trim().toLowerCase());
  if(new Set(normalized).size!==normalized.length)return contentIssue('seo.directoryTags',
    'duplicate_directory_tag','Directory tags must be unique.');
  return normalized;
}
