/** Bounded public search and social-image routes: one active release, no draft or DB filters. */
import {resolveServerPublicPage} from './public.ts';
import {loadServerEnvironment} from '../config/server.ts';
import {publicContentFromRelease,findInPublicSearch} from '../../domain/delivery/public-artifacts.ts';
import {composeOgSvg} from '../../domain/delivery/og.ts';
const common={'Cache-Control':'private, no-store, max-age=0','Vary':'Host',
  'X-Content-Type-Options':'nosniff','X-Robots-Tag':'noindex, nofollow, noarchive'};
const json=(data:unknown,status=200)=>new Response(JSON.stringify(data),{status,headers:{...common,'Content-Type':'application/json; charset=utf-8'}});
async function live(req:Request,slug:string,path:string){
  const env=loadServerEnvironment();
  // Public artifacts have a stable apex origin even when portfolio HTML uses an alias host.
  if(req.headers.get('host')!==new URL(env.APP_CANONICAL_ORIGIN).host)return null;
  const result=await resolveServerPublicPage({slug,path,form:'path',host:req.headers.get('host'),
    forwardedHost:req.headers.get('x-forwarded-host'),forwardedProto:req.headers.get('x-forwarded-proto')});
  return result.kind==='allowed'?result:null;
}
export async function publicPortfolioSearch(req:Request,slug:string){
  try{
    const url=new URL(req.url),params=[...url.searchParams.keys()];
    if(params.some(p=>!['q','limit'].includes(p))||params.some(p=>url.searchParams.getAll(p).length!==1)||
      url.search.length>200)return json({error:'INVALID_QUERY'},422);
    const query=url.searchParams.get('q')??'';
    const rawLimit=url.searchParams.get('limit')??'10';
    if(typeof query!=='string'||query.length>100||!/^([1-9]|1[0-9]|20)$/.test(rawLimit))
      return json({error:'INVALID_QUERY'},422);
    const permitted=await live(req,slug,'/search');if(!permitted)return json({error:'NOT_FOUND'},404);
    const model=publicContentFromRelease(permitted.release,{contentIds:permitted.suppressedContentIds,
      routes:permitted.suppressedRoutes,mediaIds:permitted.suppressedMediaIds});
    const matches=findInPublicSearch(model.searchIndex,query,Number(rawLimit));
    const canonical=new URL(permitted.canonicalUrl);
    return json({releaseId:permitted.release.releaseId,count:matches.length,
      items:matches.map(x=>({...x,url:new URL(`/${permitted.slug}${x.route==='/'?'':x.route}`,canonical.origin).href}))});
  }catch{return json({error:'UNAVAILABLE'},503);}
}
/** Social previews are fixed artwork prepared from release-approved values at publish time.
 * At request time only a checked identical SVG is rasterized (no live remote assets/GPU). */
export async function publicPortfolioOg(req:Request,slug:string,projectSlug?:string){
  try{
    if(new URL(req.url).search)return new Response(null,{status:404,headers:common});
    const path=projectSlug?`/projects/${projectSlug}`:'/';
    const resolved=await live(req,slug,path);
    if(!resolved)return new Response(null,{status:404,headers:common});
    const model=publicContentFromRelease(resolved.release,{contentIds:resolved.suppressedContentIds,
      routes:resolved.suppressedRoutes,mediaIds:resolved.suppressedMediaIds});
    const item=projectSlug?model.items.find(i=>i.kind==='projects'&&i.slug===projectSlug):null;
    if(projectSlug&&!item)return new Response(null,{status:404,headers:common});
    const generated=composeOgSvg(item?.title??model.profile.displayName,
      item?model.profile.displayName:model.profile.identityLabel);
    const stored=projectSlug?
      (resolved.release.seoArtifact.projectOg as Record<string,unknown>|undefined)?.[projectSlug]:
      resolved.release.seoArtifact.ogSvg;
    if(stored!==generated)return new Response(null,{status:404,headers:common});
    const sharp=(await import('sharp')).default;
    const image=await sharp(Buffer.from(generated),{limitInputPixels:1200*630}).png({compressionLevel:8}).toBuffer();
    return new Response(new Uint8Array(image),{headers:{...common,'Content-Type':'image/png',
      'Content-Security-Policy':'sandbox','Content-Length':String(image.byteLength)}});
  }catch{return new Response(null,{status:503,headers:common});}
}
