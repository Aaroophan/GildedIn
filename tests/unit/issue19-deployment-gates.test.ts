/** Tests attestations as untrusted input: they cannot prove the real provider is eligible. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {DEPLOYMENT_GATES,LAUNCH_GATES,validateReleaseEvidence,ReleaseEvidenceDenied,liveFeatureAllowed}
 from '../../src/domain/operations/deployment-gates.ts';
const now=new Date('2026-11-29T17:00:00Z');
const sha='a'.repeat(40),orgId='team_example_19',projectId='prj_example_19';
const context={sha,orgId,projectId,now};
const row=()=>({status:'verified',evidenceId:'EV-REAL-ACCOUNT-12345',reviewedAtUtc:'2026-11-29T16:00:00Z'});
function fixture(){return {schemaVersion:1,reviewId:'EV-OPERATOR-REVIEW-19',reviewedAtUtc:'2026-11-29T16:00:00Z',
 reviewedCommitSha:sha,provider:'vercel',origin:'https://aaroophan.dev',orgId,projectId,
 deploymentGates:Object.fromEntries(DEPLOYMENT_GATES.map(id=>[id,row()])),
 launchGates:Object.fromEntries(LAUNCH_GATES.map(id=>[id,row()]))};}
const refused=(why?:string)=>(e:unknown)=>e instanceof ReleaseEvidenceDenied&&(!why||e.reason.includes(why));
test('19.1 exact inventory comprises the source 10 DEP-01..18 and source 11 G-01..16 gates',()=>{
 assert.equal(DEPLOYMENT_GATES.length,18);assert.equal(LAUNCH_GATES.length,16);
 assert.equal(DEPLOYMENT_GATES[0],'DEP-01');assert.equal(DEPLOYMENT_GATES[17],'DEP-18');
 assert.equal(LAUNCH_GATES[0],'G-01');assert.equal(LAUNCH_GATES[15],'G-16');
});
test('19.6 synthetic complete review passes shape check, NOT account proof',()=>{
 assert.deepEqual(validateReleaseEvidence(fixture(),context),{reviewId:'EV-OPERATOR-REVIEW-19',sha});
});
for(const [name,mutate] of [
 ['missing gate',(x:any)=>{delete x.deploymentGates['DEP-02'];}],
 ['blocked host',(x:any)=>{x.deploymentGates['DEP-01'].status='blocked';}],
 ['blocked privacy',(x:any)=>{x.deploymentGates['DEP-02'].status='in-progress';}],
 ['blocked wildcard',(x:any)=>{x.deploymentGates['DEP-03'].status='not-started';}],
 ['blocked rollback',(x:any)=>{x.deploymentGates['DEP-11'].status='accepted-risk';}],
 ['missing source 11 gate',(x:any)=>{delete x.launchGates['G-09'];}],
 ['failed source 11 gate',(x:any)=>{x.launchGates['G-16'].status='blocked';}],
 ['missing reference',(x:any)=>{x.deploymentGates['DEP-01'].evidenceId='';}],
 ['fake reference',(x:any)=>{x.deploymentGates['DEP-01'].evidenceId='EV-DUMMY-TEST-000';}],
 ['reviewed commit mismatch',(x:any)=>{x.reviewedCommitSha='b'.repeat(40);}],
 ['unapproved project',(x:any)=>{x.projectId='prj_foreign_99';}],
 ['unapproved org',(x:any)=>{x.orgId='team_foreign_99';}],
 ['arbitrary provider',(x:any)=>{x.provider='another-cloud';}],
 ['alternate origin',(x:any)=>{x.origin='https://evil.example';}],
 ['unknown top-level key',(x:any)=>{x.admin=true;}],
 ['unknown gate key',(x:any)=>{x.deploymentGates['DEP-19']=row();}],
 ['extra gate metadata',(x:any)=>{x.deploymentGates['DEP-04'].secret='token';}],
 ['future review',(x:any)=>{x.reviewedAtUtc='2026-12-02T00:00:00Z';}],
 ['stale review',(x:any)=>{x.reviewedAtUtc='2026-09-01T00:00:00Z';}],
 ['stale gate proof',(x:any)=>{x.deploymentGates['DEP-01'].reviewedAtUtc='2026-08-01T00:00:00Z';}],
 ['tampered timestamp',(x:any)=>{x.reviewedAtUtc='2026-11-29';}],
 ['prototype key',(x:any)=>{x.__proto__={admin:true};}]
] as const) test(`19.6 review rejects ${name}`,()=>{
 const payload=fixture() as any;mutate(payload);
 if(name==='prototype key')assert.equal(Object.getPrototypeOf(payload).admin,true);
 assert.throws(()=>validateReleaseEvidence(payload,context),refused());
});
test('19.8 default-off feature policy cannot be overridden by emergency disable',()=>{
 assert.equal(liveFeatureAllowed('off',false),false);
 assert.equal(liveFeatureAllowed('on',true),false);
 assert.equal(liveFeatureAllowed(undefined,true),false);
 assert.equal(liveFeatureAllowed('on',false),true);
});
