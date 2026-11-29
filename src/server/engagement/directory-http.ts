/** Apex-only directory. Query parser is pure and returns no arbitrary Mongo predicates. */
import {classifyRequestHost} from '../../shared/domain/host.ts';
import {parseDirectoryQuery,EngagementDenied} from '../../domain/engagement/contracts.ts';
import {requireTenancyRepository} from '../../bootstrap/identity-runtime.ts';
import {loadServerEnvironment} from '../config/server.ts';
export async function getDirectory(req:Request):Promise<Response>{
  const headers={'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store',
    'X-Content-Type-Options':'nosniff','Vary':'Host','X-Robots-Tag':'noindex, nofollow'};
  try{
    const env=loadServerEnvironment(),origin=new URL(env.APP_CANONICAL_ORIGIN),classification=classifyRequestHost(
      req.headers.get('host'),req.headers.get('x-forwarded-host'),{apexHost:origin.host,allowLocalhost:env.APP_ENV==='local',
      wildcardTlsVerified:env.APP_ENV==='production'&&env.APP_WILDCARD_ENABLED==='true'&&
        env.APP_WILDCARD_TLS_VERIFIED==='true'});
    if(req.method!=='GET'||!['apex','localhost'].includes(classification.kind)||
      req.headers.get('x-forwarded-proto')&&req.headers.get('x-forwarded-proto')!==origin.protocol.slice(0,-1))
      return new Response(JSON.stringify({code:'DIRECTORY_NOT_FOUND'}),{status:404,headers});
    const query=parseDirectoryQuery(new URL(req.url));
    const result=await (await requireTenancyRepository()).searchDirectory(env.APP_CANONICAL_ORIGIN,query);
    return new Response(JSON.stringify(result),{status:200,headers});
  }catch(e){const invalid=e instanceof EngagementDenied&&e.code==='INVALID_INPUT';
    return new Response(JSON.stringify({code:invalid?'DIRECTORY_INVALID_QUERY':'DIRECTORY_UNAVAILABLE'}),
      {status:invalid?422:503,headers});}
}
