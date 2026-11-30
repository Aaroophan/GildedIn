/** Issue 20: read-only source crosswalk + evidence decision verification.
 * Never edits provider configuration, production data or source normative requirements. */
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {evaluateLaunchReadiness} from '../src/domain/operations/assurance.ts';
import {spawnSync} from 'node:child_process';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const file=p=>fs.readFileSync(path.join(root,p),'utf8');
const json=p=>JSON.parse(file(p));
const verify=spawnSync(process.execPath,['scripts/build-assurance-crosswalk.mjs','--check'],{cwd:root,encoding:'utf8'});
if(verify.status!==0)throw Error(`Source coverage map is missing/stale: ${verify.stderr.slice(0,500)}`);
const coverage=json('engineering/assurance/crosswalk.json');
const local=json('engineering/assurance/local-evidence.json');
const conflicts=[...file('engineering/decisions/spec-conflicts.md').matchAll(/^## (SPEC-CONFLICT-\d{3})/gm)].map(x=>x[1]);
const input={...coverage,openSpecConflicts:conflicts,fullApplicationBuild:local.fullApplicationBuild,
 localDatabaseFaultInjection:local.localDatabaseFaultInjection,browserAndAccessibility:local.browserAndAccessibility,
 realHostAndBilling:local.realHostAndBilling,legalPrivacyReview:local.legalPrivacyReview,
 operatorApproval:local.operatorApproval};
const verdict=evaluateLaunchReadiness(input);
const output={schemaVersion:1,kind:'SOURCE_BASELINE_LAUNCH_VERDICT',project:'GildedIn',
 authority:['docs/specifications/02-requirements-and-scope.md','docs/specifications/07-security-design.md',
 'docs/specifications/10-deployment-strategy.md','docs/specifications/11-testing-strategy.md',
 'docs/specifications/12-architecture-decision-record.md','docs/specifications/13-implementation-plan.md'],
 meaning:'A deterministic negative decision from recorded evidence, not a signature, audit, external provider inspection or authority to deploy.',
 status:verdict.decision,counts:verdict.counts,blockerCount:verdict.blockerCount,
 blockers:verdict.blockers,openSpecConflicts:conflicts,operatorApproved:local.operatorApproval};
const target='engineering/assurance/launch-decision.json';
if(process.argv.includes('--write')){
 fs.writeFileSync(path.join(root,target),JSON.stringify(output,null,2)+'\n');
 console.log(`Wrote ${target}: ${output.status}, ${verdict.blockerCount} explicit acceptance blockers.`);
}else{
 if(file(target)!==JSON.stringify(output,null,2)+'\n')throw Error('Decision file is not source-consistent; rerun guarded evidence review.');
 if(verdict.decision!=='NO_GO')throw Error('An unexpected GO decision requires independent human and live provider validation.');
 console.log(`PASS: source coverage and NO_GO decision consistent (${verdict.blockerCount} unverified/blocked items). This is not launch approval.`);
}
