/** Static release policy checks, intentionally unrelated to live provider claims. */
import {readFileSync} from 'node:fs';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
export function auditProductionRelease(src,untrusted){
 const problems=[];
 const executable=src.replace(/^\s*#.*$/gm,'');
 const need=(pattern,label)=>{if(!pattern.test(executable))problems.push(label);};
 need(/workflow_dispatch\s*:/,'must require manual dispatch');
 need(/github\.ref\s*==\s*'refs\/heads\/main'/,'must restrict release to main');
 need(/github\.ref_protected\s*==\s*true/,'branch must be protected');
 need(/environment:\s*production/,'must use protected environment');
 need(/persist-credentials:\s*false/,'checkout credentials must not persist');
 need(/permissions:\s*\n\s*contents:\s*read/,'workflow permissions must be read-only');
 need(/verify-deployment-gates\.mjs/,'must enforce complete operator gate record');
 need(/npm run verify:issue20:offline/,'must run final Issue 20 assurance before deployment');
 need(/npm run typecheck/,'must typecheck before deployment');
 need(/vercel build --prod/,'must build production-target artifact');
 need(/vercel deploy --prebuilt --prod --skip-domain/,'must stage without domain');
 need(/smoke-deployment-candidate\.mjs/,'must smoke exact candidate');
 need(/vercel promote "\$CANDIDATE_URL"/,'must promote tested candidate');
 need(/concurrency:\s*\n\s*group:/,'prevent overlapping releases');
 if(/(?:pull_request_target|workflow_run|\bpush\s*:|\bpull_request\s*:)/.test(executable))problems.push('privileged release cannot be invoked by push/PR');
 if(/vercel (?:--prod|deploy --prod(?! --skip-domain))/.test(executable))problems.push('direct domain deployment prohibited');
 for(const item of executable.matchAll(/uses:\s*([^\s#]+)/g))if(!/^[\w-]+\/[\w-]+@[a-f0-9]{40}$/.test(item[1]))problems.push('unreviewed moving action reference');
 if(/\$\{\{\s*secrets\./.test(untrusted)||/pull_request_target|workflow_run\s*:/.test(untrusted))problems.push('untrusted CI must not access secrets or privileged events');
 return problems;
}
const issues=auditProductionRelease(read('.github/workflows/release-production.yml'),read('.github/workflows/verify.yml'));
try {const config=JSON.parse(read('vercel.json'));
  if(config.git?.deploymentEnabled!==false)issues.push('provider Git auto-deployment must be disabled to prevent bypass of protected workflow');
  if(config.framework!=='nextjs')issues.push('unreviewed provider framework');
}catch{issues.push('missing or malformed provider auto-deployment disable config');}
if(issues.length){console.error(issues.join('\n'));process.exitCode=1;}
else console.log('PASS: manual protected release, exact main SHA, separate secretless CI, staged promotion and read-only smoke.');
