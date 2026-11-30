/** Issue 20.1 / 20.10: source-derived coverage and launch gate DENIAL tests.
 * Even a synthetic all-PASS fixture is not actual provider or operator evidence. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {evaluateLaunchReadiness,AssuranceDenied} from '../../src/domain/operations/assurance.ts';
import type {LaunchEvidence} from '../../src/domain/operations/assurance.ts';
const base=JSON.parse(readFileSync(new URL('../../engineering/assurance/crosswalk.json',import.meta.url),'utf8'));
const local=JSON.parse(readFileSync(new URL('../../engineering/assurance/local-evidence.json',import.meta.url),'utf8'));
const decision=JSON.parse(readFileSync(new URL('../../engineering/assurance/launch-decision.json',import.meta.url),'utf8'));
const clone=<T>(x:T):T=>structuredClone(x);
const actual=():LaunchEvidence=>({...clone(base),...local,openSpecConflicts:['SPEC-CONFLICT-001']});
const simulatedPass=():LaunchEvidence=>{
 const e=actual();e.requirements.forEach((r:any)=>r.acceptanceStatus='PASS');
 e.threats.forEach((t:any)=>t.adversarialStatus='PASS');
 e.adrs.forEach((a:any)=>a.decisionEvidenceStatus='PASS');
 e.deploymentGates.forEach((g:any)=>g.status='PASS');
 e.releaseGates.forEach((g:any)=>g.status='PASS');
 return {...e,openSpecConflicts:[],fullApplicationBuild:'PASS',localDatabaseFaultInjection:'PASS',
  browserAndAccessibility:'PASS',realHostAndBilling:'PASS',legalPrivacyReview:'PASS',operatorApproval:true};
};
const denied=(reason:string)=>(e:unknown)=>e instanceof AssuranceDenied&&e.reason.includes(reason);
test('20.1 source maps 97 P0/P1 requirements, 45 threats, 36 ADR and 34 independent gates',()=>{
 assert.deepEqual(base.counts,{requirements:97,p0:63,p1:34,threats:45,adrs:36,deploymentGates:18,releaseGates:16});
 assert.equal(base.requirements.filter((x:any)=>x.priority==='P0').length,63);
 assert.equal(base.requirements.filter((x:any)=>x.priority==='P1').length,34);
 assert.equal(base.threats.filter((x:any)=>x.inherentSeverity.includes('Critical')).length>0,true);
 assert.ok(base.requirements.every((x:any)=>x.mappedFixtureMeaning==='RELATED_REGRESSION_ONLY_NOT_CANONICAL_ACCEPTANCE'));
 assert.ok(base.threats.every((x:any)=>x.mappedFixtureMeaning==='RELATED_REGRESSION_ONLY_NOT_FULL_ATTACK_REHEARSAL'));
});
test('20.10 current evidence produces exact NO_GO record, no fabricated unit-to-acceptance upgrade',()=>{
 const evaluated=evaluateLaunchReadiness(actual());assert.equal(evaluated.decision,'NO_GO');
 assert.equal(evaluated.blockerCount,decision.blockerCount);assert.deepEqual([...evaluated.blockers],decision.blockers);
 assert.ok(evaluated.blockers.some(x=>x.includes('REQUIREMENT IAM-001 P0: NOT RUN')));
 assert.ok(evaluated.blockers.some(x=>x.includes('THREAT TH-05 (Critical): NOT RUN')));
 assert.ok(evaluated.blockers.includes('GATE DEP-01: BLOCKED'));
 assert.ok(evaluated.blockers.includes('GATE G-16: BLOCKED'));
 assert.ok(evaluated.blockers.includes('UNRESOLVED SPEC-CONFLICT-001'));
 assert.ok(evaluated.blockers.includes('operatorApproval: NOT_GRANTED'));
});
test('20.10 hypothetical fully reviewed shape can pass inventory check but never authorizes deploy',()=>{
 const verdict=evaluateLaunchReadiness(simulatedPass());assert.equal(verdict.decision,'GO');
 assert.equal(verdict.blockerCount,0);assert.equal(verdict.scope,'INVENTORY_ONLY_NOT_DEPLOYMENT_AUTHORIZATION');
});
for(const [description,mutate,reason] of [
 ['missing requirement',(e:any)=>e.requirements.pop(),'requirements-count'],
 ['duplicate requirement',(e:any)=>e.requirements[1].id=e.requirements[0].id,'requirements-duplicate'],
 ['unknown requirement',(e:any)=>e.requirements[0].id='IAM-999','requirements-missing'],
 ['modified P0 priority',(e:any)=>e.requirements.find((x:any)=>x.id==='IAM-001').priority='P1','p0-count'],
 ['unidentified test',(e:any)=>e.requirements[0].canonicalTests=['NOT-A-TEST'],'requirement-format'],
 ['missing high-risk threat',(e:any)=>e.threats.pop(),'threats-count'],
 ['duplicated threat',(e:any)=>e.threats[0].id=e.threats[1].id,'threats-duplicate'],
 ['missing ADR',(e:any)=>e.adrs.pop(),'decisions-count'],
 ['invented ADR status',(e:any)=>e.adrs[0].sourceStatus='ApprovedForever','adr-evidence'],
 ['removed deployed gate',(e:any)=>e.deploymentGates.pop(),'deployment-count'],
 ['duplicated source11 gate',(e:any)=>e.releaseGates[0].id=e.releaseGates[1].id,'release-duplicate'],
 ['invalid gate state',(e:any)=>e.releaseGates[0].status='WAIVED','gate-state'],
 ['invalid browser evidence',(e:any)=>e.browserAndAccessibility='green','evidence-state'],
 ['invalid conflict name',(e:any)=>e.openSpecConflicts=['SHOULD-IGNORE'],'conflict-records'],
 ['duplicate unresolved conflict',(e:any)=>e.openSpecConflicts.push('SPEC-CONFLICT-001'),'duplicate-conflict'],
 ['operator flag injection',(e:any)=>e.operatorApproval='true','operator-approval-type']
] as const) test(`20.1 denies ${description}`,()=>{
 const data=actual() as any;mutate(data);assert.throws(()=>evaluateLaunchReadiness(data),denied(reason));
});
for(const [name,mutate,needle] of [
 ['one P0 incomplete',(e:any)=>e.requirements.find((r:any)=>r.id==='ACC-002').acceptanceStatus='BLOCKED','REQUIREMENT ACC-002'],
 ['one P1 incomplete',(e:any)=>e.requirements.find((r:any)=>r.id==='ACC-001').acceptanceStatus='FAIL','REQUIREMENT ACC-001'],
 ['one critical threat untested',(e:any)=>e.threats[0].adversarialStatus='INCONCLUSIVE','THREAT TH-01'],
 ['one deployment proof missing',(e:any)=>e.deploymentGates[0].status='BLOCKED','GATE DEP-01'],
 ['one G gate missing',(e:any)=>e.releaseGates[15].status='NOT RUN','GATE G-16'],
 ['one conditional ADR unresolved',(e:any)=>e.adrs.find((a:any)=>a.sourceStatus==='Conditional').decisionEvidenceStatus='BLOCKED','ADR'],
 ['one spec conflict',(e:any)=>e.openSpecConflicts=['SPEC-CONFLICT-001'],'UNRESOLVED SPEC-CONFLICT-001'],
 ['one unreadable build',(e:any)=>e.fullApplicationBuild='NOT RUN','fullApplicationBuild'],
 ['one unreviewed legal disclosure',(e:any)=>e.legalPrivacyReview='BLOCKED','legalPrivacyReview'],
 ['no operator approval',(e:any)=>e.operatorApproval=false,'operatorApproval']
] as const) test(`20.10 refuses launch with ${name}`,()=>{
 const e=simulatedPass() as any;mutate(e);const verdict=evaluateLaunchReadiness(e);
 assert.equal(verdict.decision,'NO_GO');assert.ok(verdict.blockers.some(b=>b.includes(needle)));
});
