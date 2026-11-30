/** Issue 20.1: exact source-derived coverage map. This tool NEVER asserts a T-* test passed.
 * The twelve normative specifications own their language; Issue 20 plan owns primary issue mapping.
 */
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {parseCanonicalRequirements} from './check-requirements.mjs';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const read=p=>fs.readFileSync(path.join(root,p),'utf8');
const json=p=>JSON.parse(read(p));
const plan=read('docs/specifications/13-implementation-plan.md');
const reqs=parseCanonicalRequirements(read('docs/specifications/02-requirements-and-scope.md'));
const threatText=read('docs/specifications/07-security-design.md');
const decisions=json('engineering/registers/architecture-decisions.json').decisions;
const originalRequirements=json('engineering/registers/requirements.json').requirements;
const deployment=json('engineering/deployment/readiness-ledger.json');
const source11=read('docs/specifications/11-testing-strategy.md');
const exactRows=(start,end,pattern)=>plan.slice(plan.indexOf(start),plan.indexOf(end)).split('\n').filter(x=>pattern.test(x));
const asColumns=line=>line.trim().slice(1,-1).split('|').map(x=>x.trim());
const issuePaths={
  1:['src/shared/domain/limits.ts','tests/unit/architecture-and-register.test.ts'],
  2:['src/server/http/ingress.ts','tests/security/ingress.test.ts'],
  3:['src/infrastructure/mongodb/repositories.ts','tests/integration/mongo-persistence.test.ts'],
  4:['src/infrastructure/mongodb/auth-repository.ts','tests/integration/issue4-auth.test.ts'],
  5:['src/infrastructure/mongodb/tenancy-repository.ts','tests/integration/issue5-tenancy.test.ts'],
  6:['src/domain/content/schema.ts','tests/integration/issue6-content.test.ts'],
  7:['src/domain/composition/validation.ts','tests/integration/issue7-composition.test.ts'],
  8:['src/domain/design/scene.ts','tests/unit/issue8-design.test.ts'],
  9:['src/ui/owner/onboarding-wizard.tsx','tests/integration/issue9-onboarding.test.ts'],
  10:['src/domain/editor/commands.ts','tests/integration/issue10-editor.test.ts'],
  11:['src/domain/editor/autosave.ts','tests/integration/issue11-autosave.test.ts'],
  12:['src/infrastructure/mongodb/media-workspace.ts','tests/integration/issue12-media.test.ts'],
  13:['src/infrastructure/mongodb/publication-workspace.ts','tests/integration/issue13-publication.test.ts'],
  14:['src/server/tenancy/page.tsx','tests/integration/issue14-delivery.test.ts'],
  15:['src/infrastructure/remote/safe-fetch.ts','tests/integration/issue15-feeds.test.ts'],
  16:['src/infrastructure/mongodb/gilden-workspace.ts','tests/integration/issue16-gilden.test.ts'],
  17:['src/infrastructure/mongodb/engagement-workspace.ts','tests/integration/issue17-engagement.test.ts'],
  18:['src/infrastructure/mongodb/moderation-workspace.ts','tests/integration/issue18-governance.test.ts'],
  19:['src/domain/operations/deployment-gates.ts','tests/unit/issue19-deployment-gates.test.ts'],
  20:['src/domain/operations/assurance.ts','tests/unit/issue20-assurance.test.ts']
};
const assert=(ok,message)=>{if(!ok)throw Error(`Assurance crosswalk: ${message}`);};
const validRef=p=>typeof p==='string'&&Object.values(issuePaths).some(a=>a.includes(p))&&fs.existsSync(path.join(root,p));
const issueNumber=value=>{const m=/^Issue (\d+)(?:\.\d+)?$/.exec(value);assert(m,'invalid primary issue '+value);const n=Number(m[1]);assert(n>=1&&n<=20,'issue range');return n;};
const boundaryFor=issue=>{const pair=issuePaths[issue];assert(pair?.every(validRef),`missing boundary for issue ${issue}`);return {representativeSourceBoundary:pair[0],relatedRegressionFixture:pair[1]};};
const reqRows=exactRows('**Canonical requirement coverage map.**','**Threat coverage map.**',/^\|\s*`[A-Z]{2,4}-\d{3}`/);
assert(reqRows.length===97&&reqs.length===97,'97 requirements expected');
const byId=new Map(originalRequirements.map(r=>[r.id,r]));
const requirementCrosswalk=reqRows.map(line=>{
 const [idCol,priority,owner,others,tid]=asColumns(line);
 const id=idCol.replaceAll('`',''),source=byId.get(id),canonical=reqs.find(x=>x.id===id);
 assert(source&&canonical,`unknown requirement ${id}`);
 assert(priority===canonical.priority,`priority drift ${id}`);
 const tIds=[...tid.matchAll(/T-[A-Z]{2,4}-\d{2}/g)].map(m=>m[0]);
 assert(JSON.stringify(tIds)===JSON.stringify(canonical.verificationIds),`acceptance drift ${id}`);
 assert(source.requirement===canonical.requirement&&source.acceptance===canonical.acceptance,`source drift ${id}`);
 const n=issueNumber(owner);
 return {id,priority,requirement:canonical.requirement,canonicalTests:tIds,primaryIssue:owner,
  otherIssues:[...others.matchAll(/Issue \d+(?:\.\d+)?/g)].map(m=>m[0]),...boundaryFor(n),
  mappedFixtureMeaning:'RELATED_REGRESSION_ONLY_NOT_CANONICAL_ACCEPTANCE',
  acceptanceStatus:source.verificationStatus,source:'docs/specifications/02-requirements-and-scope.md'};
});
assert(new Set(requirementCrosswalk.map(r=>r.id)).size===97,'requirement duplicate');
const threatRows=threatText.slice(threatText.indexOf('## 4. Complete threat register'),threatText.indexOf('**Review rule:**')).split('\n').filter(l=>/^\|\s*\*\*TH-\d{2}\*\*/.test(l));
const threatOwners=exactRows('**Threat coverage map.**','**ADR coverage map.**',/^\|\s*`TH-\d{2}`/);
assert(threatRows.length===45&&threatOwners.length===45,'45 threats expected');
const threatOwner=new Map(threatOwners.map(line=>{const c=asColumns(line);return [c[0].replaceAll('`',''),c[1]];}));
const threatCrosswalk=threatRows.map(line=>{
 const c=asColumns(line);assert(c.length===6,'threat format');
 const id=c[0].replaceAll('*','');const owner=threatOwner.get(id);assert(owner,'threat ownership '+id);
 const n=issueNumber(owner),ids=[...c[5].matchAll(/T-[A-Z]{2,4}-\d{2}(?:\/\d{2})?/g)].flatMap(m=>{
  const [first,...suffixes]=m[0].split('/');return [first,...suffixes.map(x=>first.slice(0,-2)+x)];
 });
 assert(ids.length>0,'threat without test '+id);
 for(const tid of ids)assert(source11.includes(tid)||source11.includes(tid.replace(/-(\d{2})$/,'-$1')),`threat evidence not in source11 ${id} ${tid}`);
 return {id,stride:c[1],attack:c[2],inherentSeverity:c[3],requiredDefense:c[4],canonicalTests:ids,
  primaryIssue:owner,...boundaryFor(n),mappedFixtureMeaning:'RELATED_REGRESSION_ONLY_NOT_FULL_ATTACK_REHEARSAL',
  adversarialStatus:'NOT RUN',source:'docs/specifications/07-security-design.md'};
});
assert(new Set(threatCrosswalk.map(x=>x.id)).size===45,'threat duplicate');
const adrRows=exactRows('**ADR coverage map.**','## Issue 20.2',/^\|\s*`ADR-\d{3}`/);
assert(adrRows.length===36&&decisions.length===36,'36 decisions expected');
const decisionById=new Map(decisions.map(x=>[x.id,x]));
const adrCrosswalk=adrRows.map(line=>{
 const c=asColumns(line),id=c[0].replaceAll('`',''),source=decisionById.get(id);assert(source,'unknown ADR '+id);
 const owner=c[1],n=issueNumber(owner);
 return {id,title:source.title,sourceStatus:source.sourceStatus,verificationObligation:source.verificationObligation,
  primaryIssue:owner,...boundaryFor(n),decisionEvidenceStatus:source.implementationEvidenceStatus,
  source:'docs/specifications/12-architecture-decision-record.md'};
});
const externalGates=deployment.gates.map(g=>({id:g.id,title:g.title,status:g.status,
 requiredProof:g.requiredProof,source:'docs/specifications/10-deployment-strategy.md'}));
const releaseGates=deployment.source11ReleaseGates.map(g=>{
 const id=typeof g==='string'?g:g.id,status=typeof g==='string'?'BLOCKED':g.status;
 const match=source11.match(new RegExp('^\\|\\s*'+id+'\\s+([^|]+)\\|([^|]+)\\|([^|]+)\\|','m'));
 assert(match,'source 11 gate not found '+id);
 return {id,title:match[1].trim(),proofRequired:match[2].trim(),blocker:match[3].trim(),status,
  source:'docs/specifications/11-testing-strategy.md'};
});
assert(externalGates.length===18&&releaseGates.length===16,'gate inventory');
assert(externalGates.every(g=>g.status==='BLOCKED')&&releaseGates.every(g=>g.status==='BLOCKED'),'cannot erase unverified launch blockers');
const output={schemaVersion:1,project:'GildedIn',source:'13-implementation-plan.md Issue 20.1 and unchanged specifications',
 evidenceMeaning:'Mapping and related source fixtures, never evidence that canonical acceptance or production provider proof passed',
 counts:{requirements:97,p0:63,p1:34,threats:45,adrs:36,deploymentGates:18,releaseGates:16},
 requirements:requirementCrosswalk,threats:threatCrosswalk,adrs:adrCrosswalk,
 deploymentGates:externalGates,releaseGates};
const destination=path.join(root,'engineering/assurance/crosswalk.json');
if(process.argv.includes('--check')){
 assert(fs.existsSync(destination),'crosswalk not generated');
 assert(read('engineering/assurance/crosswalk.json')===JSON.stringify(output,null,2)+'\n','crosswalk drift');
 console.log('PASS: authoritative mapping of 97 requirements, 45 threats, 36 ADRs and 34 launch gates; no acceptance claims.');
}else{
 fs.writeFileSync(destination,JSON.stringify(output,null,2)+'\n');
 console.log('Generated complete Issue 20.1 crosswalk: 97/45/36/34 source-derived records.');
}
