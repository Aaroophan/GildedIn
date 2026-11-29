/** Explicitly owner-only SEO draft endpoint. Public crawlers never consume drafts. */
import {requireApexActor} from '../identity/http.ts';
import {requireContentRepository} from '../../bootstrap/identity-runtime.ts';
import {readBoundedJson} from '../http/ingress.ts';
import {parsePortfolioId} from '../../shared/domain/identifiers.ts';
import {parseOwnerSeo,readOwnerSeo} from '../../domain/delivery/seo-settings.ts';
import {ContentDenied} from '../../domain/content/errors.ts';
import {contentError,requiredIfMatch,parseMutationToken,optionsDenied} from '../content/http.ts';
import {newRequestId} from '../security/crypto.ts';
export {optionsDenied};
function parseId(raw:string){try{return parsePortfolioId(raw);}catch{throw new ContentDenied('CONTENT_NOT_FOUND');}}
function respond(value:unknown,revision:number){return new Response(JSON.stringify(value),{status:200,headers:{
  'Content-Type':'application/json; charset=utf-8','Cache-Control':'private, no-store, max-age=0',
  'X-Content-Type-Options':'nosniff','Vary':'Host, Origin, Cookie','X-Robots-Tag':'noindex, nofollow',
  'X-Request-Id':newRequestId(),ETag:`"rev-${revision}"`}});}
export async function getOwnerSeo(req:Request,raw:string):Promise<Response>{
  try{const actor=await requireApexActor(req,false);
    if(new URL(req.url).search)throw new ContentDenied('CONTENT_INVALID');
    const draft=await (await requireContentRepository()).getOwnedDraft(actor,parseId(raw));
    return respond({revision:draft.revision,seo:readOwnerSeo(draft.seo)},draft.revision);
  }catch(e){return contentError(e);}
}
export async function putOwnerSeo(req:Request,raw:string):Promise<Response>{
  try{const actor=await requireApexActor(req,true);
    const revision=requiredIfMatch(req),clientMutationId=parseMutationToken(req);
    const body=parseOwnerSeo(await readBoundedJson(req,2048));
    const changed=await (await requireContentRepository()).putSeo(actor,parseId(raw),body,revision,clientMutationId);
    if(changed.kind==='conflict')throw new ContentDenied('CONTENT_CONFLICT',[
      {path:'revision',code:'stale_revision',message:'Reload the latest draft before updating its SEO settings.'}]);
    return respond({status:changed.kind,revision:changed.draft.revision,seo:readOwnerSeo(changed.draft.seo)},
      changed.draft.revision);
  }catch(e){return contentError(e);}
}
