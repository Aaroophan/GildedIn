/** Explicitly authorized, GET-only production-target smoke. Uses NO cookies or tenant data.
 * Real browser OAuth, wildcard TLS, CDN revocation and accessibility still require review. */
import {validateCandidateUrl} from './validate-deployment-url.mjs';
const root=validateCandidateUrl(process.env.CANDIDATE_URL);
const paths=['/','/unlikely-gildedin-issue19-missing-page','/api/v1/accounts/me'];
const expectedStatus=[new Set([200]),new Set([404]),new Set([401,403,404])];
for(let i=0;i<paths.length;i++){
  const ctl=new AbortController(),timer=setTimeout(()=>ctl.abort(),7000);
  try{
    const res=await fetch(root+paths[i],{method:'GET',redirect:'manual',signal:ctl.signal,cache:'no-store',
      headers:{'Accept':'text/html, application/problem+json'}});
    if(!expectedStatus[i].has(res.status))throw Error('unexpected-response-status');
    if(!/no-store/i.test(res.headers.get('cache-control')??''))throw Error('nonprivate-cache-policy');
    if(res.headers.get('x-content-type-options')!=='nosniff')throw Error('missing-nosniff');
    if(!/default-src/i.test(res.headers.get('content-security-policy')??''))throw Error('missing-csp');
    if(i===2&&res.headers.get('access-control-allow-origin')==='*')throw Error('credentialed-cors-risk');
    await res.body?.cancel();
  }catch(e){console.error(`BLOCKED: staged candidate smoke ${i+1} failed (${e?.message??'unknown'}).`);process.exitCode=2;break;}
  finally{clearTimeout(timer);}
}
if(!process.exitCode)console.log('PASS: read-only staged candidate route/headers smoke (not a live-host acceptance certificate).');
