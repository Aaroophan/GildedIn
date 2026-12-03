/** Host-aware crawler controls; call authoritative live public gate before listing routes. */
import {loadServerEnvironment} from '../config/server.ts';
import {requireTenancyRepository} from '../../bootstrap/identity-runtime.ts';
import {classifyRequestHost} from '../../shared/domain/host.ts';
import {resolveServerPublicPage} from './public.ts';
import {robotsText,sitemapXml} from '../../domain/delivery/seo.ts';
import {parsePublicRoute,canonicalApexUrl} from '../../domain/tenancy/routing.ts';

const baseHeaders={'Content-Type':'text/plain; charset=utf-8','Cache-Control':'private, no-store, max-age=0',
  'X-Content-Type-Options':'nosniff','X-Robots-Tag':'noindex, nofollow, noarchive','Vary':'Host'};
function host(req:Request){
  const env=loadServerEnvironment(),origin=new URL(env.APP_CANONICAL_ORIGIN);
  const verified=env.APP_ENV==='production'&&env.APP_WILDCARD_ENABLED==='true'&&env.APP_WILDCARD_TLS_VERIFIED==='true';
  if(req.headers.get('x-forwarded-proto')&&req.headers.get('x-forwarded-proto')!==origin.protocol.slice(0,-1))
    return {kind:'denied'} as const;
  const h=classifyRequestHost(req.headers.get('host'),req.headers.get('x-forwarded-host'),{
    apexHost:origin.host,allowLocalhost:env.APP_ENV==='local',wildcardTlsVerified:verified});
  return {kind:h.kind,slug:h.kind==='tenant-host'?h.slug:undefined,origin:env.APP_CANONICAL_ORIGIN};
}
function response(text:string,type='text/plain; charset=utf-8',status=200){
  return new Response(text,{status,headers:{...baseHeaders,'Content-Type':type}});
}
export async function crawlerRobots(req:Request):Promise<Response>{
  try{
    const h=host(req);if(!('origin' in h)||typeof h.origin!=='string')return response('',undefined,404);
    if(h.kind==='www')return Response.redirect(`${new URL(h.origin).origin}/robots.txt`,308);
    if(!['apex','localhost','tenant-host'].includes(h.kind))return response('',undefined,404);
    return response(robotsText(h.origin,h.kind==='tenant-host'?'tenant-host':'apex'));
  }catch{return response('',undefined,503);}
}
export async function crawlerSitemap(req:Request):Promise<Response>{
  try{
    const h=host(req);if(!('origin' in h)||typeof h.origin!=='string')return response('',undefined,404);
    if(h.kind==='www')return Response.redirect(`${new URL(h.origin).origin}/sitemap.xml`,308);
    if(h.kind==='tenant-host'&&h.slug){
      const pub=await resolveServerPublicPage({slug:h.slug,path:'/',form:'subdomain',
        host:req.headers.get('host'),forwardedHost:req.headers.get('x-forwarded-host'),
        forwardedProto:req.headers.get('x-forwarded-proto')});
      if(pub.kind!=='allowed'||pub.robots!=='index')return response(sitemapXml([],h.origin),'application/xml; charset=utf-8');
      const entries=pub.release.manifest.enabledRoutes.filter(s=>s!=='/search'&&
        !pub.suppressedRoutes.includes(s)).flatMap(path=>{
        const route=parsePublicRoute(path);if(!route)return [];
        if(route.kind==='project-detail'&&pub.suppressedContentIds.some(id=>
          (pub.release.payload.contentCollections as {items?:{slug?:string;contentId?:string}[]}[]|undefined)
          ?.some(c=>c.items?.some(i=>i.contentId===id&&i.slug===route.slug))))return [];
        return [{url:canonicalApexUrl(h.origin,pub.slug,route),modified:pub.release.createdAt}];
      });
      return response(sitemapXml(entries,h.origin),'application/xml; charset=utf-8');
    }
    if(h.kind!=='apex'&&h.kind!=='localhost')return response('',undefined,404);
    const entries=await (await requireTenancyRepository()).publicSitemap(h.origin,100);
    return response(sitemapXml(entries,h.origin),'application/xml; charset=utf-8');
  }catch{return response('',undefined,503);}
}
