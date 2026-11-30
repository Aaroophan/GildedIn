/** Issue 20: deterministic launch evidence summarizer; no provider calls or implicit approval.
 * This is an evidence INVENTORY decision. The protected release separately validates
 * reviewed external proofs and target SHA and may deny even when this returns GO. */
export type AssuranceState='PASS'|'FAIL'|'BLOCKED'|'NOT RUN'|'INCONCLUSIVE';
export interface RequirementAssessment {readonly id:string;readonly priority:'P0'|'P1';readonly acceptanceStatus:AssuranceState;readonly canonicalTests:readonly string[];}
export interface ThreatAssessment {readonly id:string;readonly inherentSeverity:string;readonly adversarialStatus:AssuranceState;readonly canonicalTests:readonly string[];}
export interface DecisionAssessment {readonly id:string;readonly sourceStatus:string;readonly decisionEvidenceStatus:AssuranceState;}
export interface GateAssessment {readonly id:string;readonly status:AssuranceState;readonly requiredProof?:string;}
export interface LaunchEvidence {
 readonly requirements:readonly RequirementAssessment[];
 readonly threats:readonly ThreatAssessment[];
 readonly adrs:readonly DecisionAssessment[];
 readonly deploymentGates:readonly GateAssessment[];
 readonly releaseGates:readonly GateAssessment[];
 readonly openSpecConflicts:readonly string[];
 readonly fullApplicationBuild:AssuranceState;
 readonly localDatabaseFaultInjection:AssuranceState;
 readonly browserAndAccessibility:AssuranceState;
 readonly realHostAndBilling:AssuranceState;
 readonly legalPrivacyReview:AssuranceState;
 readonly operatorApproval:boolean;
}
export interface LaunchDecision {
 readonly decision:'GO'|'NO_GO';
 readonly scope:'INVENTORY_ONLY_NOT_DEPLOYMENT_AUTHORIZATION';
 readonly counts:Readonly<{requirements:number;p0:number;p1:number;threats:number;adrs:number;deploymentGates:number;releaseGates:number}>;
 readonly blockers:readonly string[];
 readonly blockerCount:number;
}
export class AssuranceDenied extends Error {readonly code='ASSURANCE_INPUT_DENIED'; readonly reason:string;
 constructor(reason:string){super(`Assurance input denied: ${reason}`);this.reason=reason;}}
const series=(n:number,prefix:string,digits:number)=>Array.from({length:n},(_,i)=>`${prefix}-${String(i+1).padStart(digits,'0')}`);
const STATES:readonly string[]=['PASS','FAIL','BLOCKED','NOT RUN','INCONCLUSIVE'];
const validState=(x:unknown):x is AssuranceState=>typeof x==='string'&&STATES.includes(x);
function assert(ok:unknown,reason:string):asserts ok { if(!ok)throw new AssuranceDenied(reason); }
function validateInventory<T extends {id:string}>(input:readonly T[],expected:readonly string[],kind:string):void {
 assert(Array.isArray(input)&&input.length===expected.length,`${kind}-count`);
 const ids=input.map(x=>x?.id);
 assert(new Set(ids).size===expected.length,`${kind}-duplicate`);
 for(const id of expected)assert(ids.includes(id),`${kind}-missing-${id}`);
}
const canonical=(x:unknown)=>Array.isArray(x)&&x.length>0&&x.every(v=>typeof v==='string'&&/^T-[A-Z]{2,4}-\d{2}$/.test(v));
/** PASS means matching reviewed evidence was recorded elsewhere, not proof of its authenticity.
 * Unavailable, unperformed, stale, conditional, failed or partially tested conditions block GO. */
export function evaluateLaunchReadiness(e:LaunchEvidence):LaunchDecision {
 assert(e&&typeof e==='object','missing-evidence');
 return evaluateValidated(e);
}
function evaluateValidated(e:LaunchEvidence):LaunchDecision {
 assert(e.requirements.length===97,'requirements-count');
 const groups={ACC:2,ADM:3,AI:10,ANA:1,CNT:11,CON:1,EDT:10,IAM:9,MED:5,OPS:7,PRF:3,PUB:8,SEC:12,SEO:2,TEN:9,UX:4};
 validateInventory(e.requirements,Object.entries(groups).flatMap(([prefix,count])=>series(count,prefix,3)),'requirements');
 assert(e.requirements.filter(x=>x.priority==='P0').length===63,'p0-count');
 assert(e.requirements.filter(x=>x.priority==='P1').length===34,'p1-count');
 assert(new Set(e.requirements.map(x=>x.id)).size===97,'requirement-duplicates');
 assert(e.requirements.every(x=>/^[A-Z]{2,4}-\d{3}$/.test(x.id)&&canonical(x.canonicalTests)&&validState(x.acceptanceStatus)), 'requirement-format');
 validateInventory(e.threats,series(45,'TH',2),'threats');
 validateInventory(e.adrs,series(36,'ADR',3),'decisions');
 validateInventory(e.deploymentGates,series(18,'DEP',2),'deployment');
 validateInventory(e.releaseGates,series(16,'G',2),'release');
 for(const t of e.threats)assert(canonical(t.canonicalTests)&&validState(t.adversarialStatus)&&typeof t.inherentSeverity==='string'&&t.inherentSeverity.length>0,`threat-evidence-${t.id}`);
 for(const a of e.adrs)assert(['Baseline','Conditional','Pending','Accepted risk'].includes(a.sourceStatus)&&validState(a.decisionEvidenceStatus),`adr-evidence-${a.id}`);
 for(const g of [...e.deploymentGates,...e.releaseGates])assert(validState(g.status),`gate-state-${g.id}`);
 assert(Array.isArray(e.openSpecConflicts)&&e.openSpecConflicts.every(x=>typeof x==='string'&&/^SPEC-CONFLICT-\d{3}$/.test(x)), 'conflict-records');
 assert(new Set(e.openSpecConflicts).size===e.openSpecConflicts.length,'duplicate-conflict');
 for(const field of ['fullApplicationBuild','localDatabaseFaultInjection','browserAndAccessibility','realHostAndBilling','legalPrivacyReview'] as const)
   assert(validState(e[field]),`evidence-state-${field}`);
 assert(typeof e.operatorApproval==='boolean','operator-approval-type');
 const blockers:string[]=[];
 for(const r of e.requirements)if(r.acceptanceStatus!=='PASS')blockers.push(`REQUIREMENT ${r.id} ${r.priority}: ${r.acceptanceStatus}`);
 for(const t of e.threats)if(t.adversarialStatus!=='PASS')blockers.push(`THREAT ${t.id} (${t.inherentSeverity}): ${t.adversarialStatus}`);
 for(const a of e.adrs)if(a.decisionEvidenceStatus!=='PASS')blockers.push(`ADR ${a.id} (${a.sourceStatus}): ${a.decisionEvidenceStatus}`);
 for(const g of [...e.deploymentGates,...e.releaseGates])if(g.status!=='PASS')blockers.push(`GATE ${g.id}: ${g.status}`);
 for(const c of e.openSpecConflicts)blockers.push(`UNRESOLVED ${c}`);
 for(const field of ['fullApplicationBuild','localDatabaseFaultInjection','browserAndAccessibility','realHostAndBilling','legalPrivacyReview'] as const)
   if(e[field]!=='PASS')blockers.push(`${field}: ${e[field]}`);
 if(!e.operatorApproval)blockers.push('operatorApproval: NOT_GRANTED');
 return Object.freeze({decision:blockers.length?'NO_GO':'GO',scope:'INVENTORY_ONLY_NOT_DEPLOYMENT_AUTHORIZATION',
  counts:Object.freeze({requirements:e.requirements.length,p0:63,p1:34,threats:e.threats.length,adrs:e.adrs.length,
   deploymentGates:e.deploymentGates.length,releaseGates:e.releaseGates.length}),blockers:Object.freeze(blockers),blockerCount:blockers.length});
}
