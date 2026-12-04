/** One-time migration for an obsolete Issue 1 Next metadata file left by in-place ZIP extraction. */
import {existsSync,readFileSync,unlinkSync,rmSync} from 'node:fs';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';

// Only the precise obsolete source is eligible. Never erase an edited source file.
export const LEGACY_ROBOTS_SOURCE=`import type { MetadataRoute } from 'next';
/** During Issue 1 there are no published releases and no indexable tenant URLs. */
export default function robots(): MetadataRoute.Robots { return {rules: {userAgent:'*',disallow:'/'} }; }
`;
const canonical=(source)=>source.replace(/\r\n/g,'\n').trimEnd();

export function repairLegacyRobots({appRoot=resolve(import.meta.dirname,'..','src','app'),log=()=>{}}={}){
  const legacy=resolve(appRoot,'robots.ts');
  if(!existsSync(legacy))return {status:'already-clean'};
  const handler=resolve(appRoot,'robots.txt','route.ts');
  if(!existsSync(handler)||!readFileSync(handler,'utf8').includes('crawlerRobots'))
    throw new Error('ROUTE_REPAIR_REFUSED: reviewed host-aware robots.txt/route.ts is absent');
  if(canonical(readFileSync(legacy,'utf8'))!==canonical(LEGACY_ROBOTS_SOURCE))
    throw new Error('ROUTE_REPAIR_REFUSED: robots.ts differs from the known obsolete stub; review it manually');
  unlinkSync(legacy);
  // Next/Turbopack may cache the duplicate route from the old extraction.
  const nextCache=resolve(appRoot,'..','..','.next');
  if(existsSync(nextCache)){
    rmSync(nextCache,{recursive:true,force:true,maxRetries:2,retryDelay:100});
    log('Cleared stale .next after removing the obsolete robots metadata file.');
  }
  log('Removed obsolete src/app/robots.ts left by in-place ZIP extraction.');
  return {status:'removed-known-legacy-stub'};
}

if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
  try{
    const result=repairLegacyRobots({log:console.log});
    if(result.status==='already-clean')console.log('Route preparation: already clean.');
  }catch(error){console.error(error instanceof Error?error.message:String(error));process.exitCode=1;}
}
