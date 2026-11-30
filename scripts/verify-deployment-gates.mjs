/** Protected release only. No provider calls, no logging evidence or secrets. */
import {validateReleaseEvidence} from '../src/domain/operations/deployment-gates.ts';
const sha=process.env.GITHUB_SHA??'';
const orgId=process.env.VERCEL_ORG_ID??'';
const projectId=process.env.VERCEL_PROJECT_ID??'';
const raw=process.env.GILDEDIN_RELEASE_EVIDENCE_JSON??'';
try {
  if(process.env.GITHUB_REF!=='refs/heads/main'||process.env.GITHUB_REF_PROTECTED!=='true')throw Error('unprotected-branch');
  if(raw.length<100||raw.length>24000)throw Error('missing-or-overlong-evidence');
  const result=validateReleaseEvidence(JSON.parse(raw),{sha,orgId,projectId,now:new Date()});
  if(!/^([0-9]+)\.([0-9]+)\.([0-9]+)$/.test(process.env.VERCEL_CLI_VERSION??''))throw Error('unpinned-vercel-cli');
  console.log(`PASS: operator-reviewed protected release record ${result.reviewId}; actual live proofs remain the operator's responsibility.`);
}catch(e){console.error(`BLOCKED: release evidence is absent, unsafe, or incomplete (${e?.reason??e?.message??'unknown'}).`);process.exitCode=2;}
