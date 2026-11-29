/** Account export and irreversible deletion. Exact apex session + server-side recent authentication. */
import {requireApexActor} from '../identity/http.ts';
import {clearSessionCookie} from '../identity/session-cookie.ts';
import {readBoundedJson} from '../http/ingress.ts';
import {requireAccountLifecycle,requireModerationWorkspace} from '../../bootstrap/identity-runtime.ts';
import {AccountLifecycleDenied} from '../../domain/account/contracts.ts';
import {IdentityDenied} from '../../domain/identity/contracts.ts';
const base={'Cache-Control':'private, no-store, max-age=0','X-Content-Type-Options':'nosniff',
  'Referrer-Policy':'no-referrer','X-Robots-Tag':'noindex, nofollow, noarchive','Vary':'Cookie, Host, Origin'};
const json=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,
  headers:{...base,'Content-Type':'application/json; charset=utf-8'}});
function failure(error:unknown){const code=error instanceof AccountLifecycleDenied?error.code:
  error instanceof IdentityDenied?error.code==='NOT_AUTHENTICATED'?'NOT_FOUND':
    error.code==='REAUTHENTICATION_REQUIRED'?'REAUTH_REQUIRED':'NOT_FOUND':'UNAVAILABLE';
 const status=code==='INVALID_INPUT'?422:code==='NOT_FOUND'?404:code==='REAUTH_REQUIRED'?403:
   code==='CONFLICT'?409:code==='EXPORT_LIMIT'?413:503;
 return new Response(JSON.stringify({code:`ACCOUNT_${code}`,
   message:code==='REAUTH_REQUIRED'?'Sign in again before exporting or deleting your account.':
     status===503?'This operation is temporarily unavailable.':'The operation was not accepted.'}),
   {status,headers:{...base,'Content-Type':'application/problem+json'}});
}
export async function exportAccount(req:Request):Promise<Response>{
 try{
   if(req.method!=='GET'||new URL(req.url).search)throw new AccountLifecycleDenied('INVALID_INPUT');
   const actor=await requireApexActor(req,false),bytes=await (await requireAccountLifecycle()).exportOwned(actor);
   return new Response(Buffer.from(bytes),{status:200,headers:{...base,
     'Content-Type':'application/zip','Content-Disposition':'attachment; filename="gildedin-owner-export.zip"',
     'Content-Length':String(bytes.byteLength)}});
 }catch(e){return failure(e);}
}
export async function deleteAccount(req:Request):Promise<Response>{
 try{
   if(req.method!=='POST'||new URL(req.url).search)throw new AccountLifecycleDenied('INVALID_INPUT');
   const actor=await requireApexActor(req,true),raw=await readBoundedJson(req,160);
   if(!raw||typeof raw!=='object'||Array.isArray(raw)||Object.keys(raw).length!==1||
     (raw as Record<string,unknown>).confirmDelete!==true)throw new AccountLifecycleDenied('INVALID_INPUT');
   const key=req.headers.get('idempotency-key')??'',workspace=await requireAccountLifecycle();
   const accepted=await workspace.beginDeletion(actor,key);
   // Physical cleanup is an opportunistic bounded inline attempt, NOT a background promise.
   let cleanup:{stage:string;checkpoint?:string}={stage:'requested'};
   try{cleanup=await workspace.reconcile(accepted.operationId,4);}catch{/* Suppression is committed, cleanup remains pending. */}
   return new Response(JSON.stringify({...accepted,cleanupStage:cleanup.stage,
     notice:'Public access is disabled. Live object cleanup may remain pending and provider backups/caches have separate retention.'}),
     {status:202,headers:{...base,'Content-Type':'application/json; charset=utf-8',
       'Set-Cookie':clearSessionCookie()}});
 }catch(e){return failure(e);}
}
/** Explicit operator reconciliation; no cron or undocumented background tasks. */
export async function reconcileDeletion(req:Request,operationId:string):Promise<Response>{
 try{
   if(req.method!=='POST'||new URL(req.url).search)throw new AccountLifecycleDenied('INVALID_INPUT');
   const actor=await requireApexActor(req,true);
   const raw=await readBoundedJson(req,50);
   if(!raw||typeof raw!=='object'||Array.isArray(raw)||Object.keys(raw).length!==0)
     throw new AccountLifecycleDenied('INVALID_INPUT');
   await (await requireModerationWorkspace()).auditAdministrativeCleanup(actor);
   return json(await (await requireAccountLifecycle()).reconcile(operationId,8));
 }catch(e){return failure(e);}
}
export const optionsDenied=()=>new Response(null,{status:403,headers:{'Cache-Control':'no-store','Vary':'Origin'}});
