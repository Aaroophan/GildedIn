/** Issue 19: deterministic REVIEW RECORD validation, never proof of a live provider setting.
 * Enforced in the protected release job; actual evidence is verified by the operator. */
export const DEPLOYMENT_GATES = Array.from({length:18},(_,i)=>`DEP-${String(i+1).padStart(2,'0')}`) as readonly string[];
export const LAUNCH_GATES = Array.from({length:16},(_,i)=>`G-${String(i+1).padStart(2,'0')}`) as readonly string[];
export class ReleaseEvidenceDenied extends Error {
  readonly code='RELEASE_EVIDENCE_DENIED';
  readonly reason:string;
  constructor(reason:string){super(`Release evidence denied: ${reason}`);this.reason=reason;}
}
export interface DeploymentEvidenceInput {
  readonly sha:string;readonly projectId:string;readonly orgId:string;
  readonly now:Date;
}
const plain=(v:unknown):v is Record<string,unknown>=>
  v!==null&&typeof v==='object'&&!Array.isArray(v)&&
  (Object.getPrototypeOf(v)===Object.prototype||Object.getPrototypeOf(v)===null);
const exact=(v:Record<string,unknown>,keys:readonly string[])=>
  Object.keys(v).length===keys.length&&Object.keys(v).every(k=>keys.includes(k));
const ident=(v:unknown)=>typeof v==='string'&&/^[a-zA-Z0-9_-]{5,100}$/.test(v);
const sha40=(v:unknown)=>typeof v==='string'&&/^[a-f0-9]{40}$/.test(v);
const evidenceId=(v:unknown)=>typeof v==='string'&&/^EV-[A-Z0-9-]{6,72}$/.test(v)&&!/(?:PLACEHOLDER|EXAMPLE|DUMMY|TEST|FAKE|TODO|TBD)/.test(v);
const timestamp=(v:unknown,now:Date)=>{
  if(typeof v!=='string'||!/^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}Z$/.test(v))return false;
  const ms=Date.parse(v),age=now.getTime()-ms;
  return Number.isFinite(ms)&&new Date(ms).toISOString().slice(0,19)+'Z'===v&&age>=0&&age<=30*86400000;
};
/** A forged / incomplete / stale checklist must never allow deployment. Evidence references
 * are pointers into an OPERATOR-REVIEWED private register, not cryptographic verification. */
export function validateReleaseEvidence(value:unknown,expected:DeploymentEvidenceInput):{reviewId:string;sha:string} {
  const deny=(reason:string):never=>{throw new ReleaseEvidenceDenied(reason);};
  if(!plain(value)||!exact(value,['schemaVersion','reviewId','reviewedAtUtc','reviewedCommitSha','provider','origin','orgId','projectId','deploymentGates','launchGates']))return deny('top-level-schema');
  if(value.schemaVersion!==1||!evidenceId(value.reviewId))return deny('review-identity');
  if(!timestamp(value.reviewedAtUtc,expected.now))return deny('stale-or-unverifiable-review');
  if(!sha40(value.reviewedCommitSha)||value.reviewedCommitSha!==expected.sha)return deny('reviewed-commit-mismatch');
  if(value.origin!=='https://aaroophan.dev')return deny('origin-mismatch');
  if(value.provider!=='vercel')return deny('unreviewed-host-substitution');
  if(!ident(value.orgId)||value.orgId!==expected.orgId||!ident(value.projectId)||value.projectId!==expected.projectId)
    return deny('target-project-mismatch');
  for(const [name,required,rows] of [['deployment',DEPLOYMENT_GATES,value.deploymentGates],['launch',LAUNCH_GATES,value.launchGates]] as const){
    if(!plain(rows)||!exact(rows,required))return deny(`${name}-gate-inventory`);
    for(const id of required){
      const row=rows[id];
      if(!plain(row)||!exact(row,['status','evidenceId','reviewedAtUtc'])||row.status!=='verified'||
         !evidenceId(row.evidenceId)||!timestamp(row.reviewedAtUtc,expected.now))return deny(`${name}-unverified-${id}`);
    }
  }
  return Object.freeze({reviewId:value.reviewId as string,sha:value.reviewedCommitSha as string});
}
/** Conservative runtime kill switches. Never modify current policy, approvals or release data. */
export function liveFeatureAllowed(flag:'on'|'off'|undefined,emergencyOff:boolean):boolean {
  return flag==='on'&&!emergencyOff;
}
