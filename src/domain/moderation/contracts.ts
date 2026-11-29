/** Issue 18: pure, strict report, moderation and appeal commands. No executable owner text. */
import {parsePublicRoute} from '../tenancy/routing.ts';
export type ReportReason='impersonation'|'phishing'|'malware'|'harassment'|'other';
export type ModerationReason=ReportReason|'policy_violation';
export class ModerationDenied extends Error{
  readonly code:'INVALID_INPUT'|'FORBIDDEN'|'NOT_FOUND'|'CONFLICT'|'UNAVAILABLE'|'THROTTLED'|'REAUTH_REQUIRED';
  constructor(code:ModerationDenied['code']){super(code);this.name='ModerationDenied';this.code=code;}
}
const fail=():never=>{throw new ModerationDenied('INVALID_INPUT');};
function object(value:unknown,keys:readonly string[],required:readonly string[]):Record<string,unknown>{
  if(!value||typeof value!=='object'||Array.isArray(value)||Object.getPrototypeOf(value)!==Object.prototype) return fail();
  const v=value as Record<string,unknown>;
  if(Object.keys(v).some(k=>!keys.includes(k))||required.some(k=>!Object.hasOwn(v,k)))return fail();
  return v;
}
function plain(value:unknown,max:number,min=0,lines=false):string{
  if(typeof value!=='string'||value.trim().length<min||value.length>max||
    (lines?/[<>\u0000-\u0008\u000b-\u001f\u007f]/u:/[<>\u0000-\u001f\u007f]/u).test(value))return fail();
  return value.trim();
}
function reason(value:unknown,options:readonly string[]):ModerationReason{
  if(typeof value!=='string'||!options.includes(value))return fail();return value as ModerationReason;
}
const reportReasons=['impersonation','phishing','malware','harassment','other'];
const policyReasons=[...reportReasons,'policy_violation'];
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
export function parseAbuseReport(raw:unknown):{reasonCode:ReportReason;publicRoute:string;description?:string}{
  const r=object(raw,['reasonCode','publicRoute','description'],['reasonCode','publicRoute']);
  const reasonCode=reason(r.reasonCode,reportReasons) as ReportReason;
  const publicRoute=plain(r.publicRoute,160,1);
  if(!publicRoute.startsWith('/')||publicRoute.startsWith('//')||!parsePublicRoute(publicRoute)||
    /[?#\\%]/.test(publicRoute))return fail();
  const description=r.description===undefined?undefined:plain(r.description,500,0,true);
  return {reasonCode,publicRoute,...(description?{description}:{})};
}
export function parseAppeal(raw:unknown):{reasonCode:'review_requested';description:string}{
  const v=object(raw,['description','reasonCode'],['description','reasonCode']);
  if(v.reasonCode!=='review_requested')return fail();
  return {reasonCode:'review_requested',description:plain(v.description,500,12,true)};
}
export interface ModerationCommand {action:'apply'|'lift';scope:'portfolio'|'content_item';
  effect:'suspend'|'deny_public';reasonCode:ModerationReason;expectedSecurityVersion:number;
  internalExplanation?:string;}
export function parseModerationCommand(raw:unknown,scope:ModerationCommand['scope']):ModerationCommand{
  const r=object(raw,['action','scope','effect','reasonCode','expectedSecurityVersion','internalExplanation'],
    ['action','scope','effect','reasonCode','expectedSecurityVersion']);
  if(!['apply','lift'].includes(r.action as string)||r.scope!==scope||
    r.effect!==(scope==='portfolio'?'suspend':'deny_public')||
    !Number.isSafeInteger(r.expectedSecurityVersion)||(r.expectedSecurityVersion as number)<0)return fail();
  const explanation=r.internalExplanation===undefined?undefined:plain(r.internalExplanation,300,0,true);
  return {action:r.action as 'apply'|'lift',scope,effect:r.effect as ModerationCommand['effect'],
    reasonCode:reason(r.reasonCode,policyReasons),expectedSecurityVersion:r.expectedSecurityVersion as number,
    ...(explanation?{internalExplanation:explanation}:{})};
}
export function parseReportResolution(raw:unknown):{action:'under_review'|'resolved'|'dismissed';
  reasonCode:ModerationReason;expectedStatus:'new'|'under_review';internalExplanation?:string}{
  const r=object(raw,['action','reasonCode','expectedStatus','internalExplanation'],
    ['action','reasonCode','expectedStatus']);
  if(!['under_review','resolved','dismissed'].includes(r.action as string)||
    !['new','under_review'].includes(r.expectedStatus as string))return fail();
  const explanation=r.internalExplanation===undefined?undefined:plain(r.internalExplanation,300,0,true);
  return {action:r.action as 'under_review'|'resolved'|'dismissed',
    reasonCode:reason(r.reasonCode,policyReasons),expectedStatus:r.expectedStatus as 'new'|'under_review',
    ...(explanation?{internalExplanation:explanation}:{})};
}
export function parseReportId(raw:string):string{
  if(!/^report_[a-f0-9]{32}$/.test(raw))return fail();return raw;
}
export function parseItemId(raw:string):string{
  if(!uuid.test(raw)&&!/^[a-z][a-z0-9_:-]{1,110}$/.test(raw))return fail();return raw;
}
