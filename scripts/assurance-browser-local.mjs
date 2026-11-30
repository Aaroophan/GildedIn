/** Issue 20.4 / 20.6: opt-in, read-only localhost browser smoke.
 * This deliberately cannot satisfy the full browser, accessibility or Web Vitals release gate.
 * Never sends credentials, follows redirects, or contacts deployed/production websites. */
import {execFileSync} from 'node:child_process';
import {existsSync,mkdtempSync,rmSync} from 'node:fs';
import {resolve,join} from 'node:path';
import {tmpdir} from 'node:os';
import {fileURLToPath} from 'node:url';

export function parseLocalTarget(input) {
  if(typeof input!=='string'||input.length>160)throw Error('BROWSER_TARGET_INVALID');
  let url;
  try { url=new URL(input); } catch { throw Error('BROWSER_TARGET_INVALID'); }
  const allowed=['127.0.0.1','localhost'];
  const port=url.port;
  if(url.protocol!=='http:'||!allowed.includes(url.hostname)||!/^(3000|3001|3002|3003|3004|3005)$/.test(port)||
     url.username||url.password||url.pathname!=='/'||url.search||url.hash||url.origin+'/'!==url.href){
    throw Error('BROWSER_TARGET_MUST_BE_EXACT_LOCAL_TEST_ORIGIN');
  }
  return url.origin;
}
export function localSmokeReady(env){
  if(env.APP_ENV!=='test'||env.GILDEDIN_LOCAL_BROWSER_PROBE!=='YES')throw Error('BROWSER_PROBE_NOT_APPROVED_FOR_LOCAL_SYNTHETIC_TEST');
  return parseLocalTarget(env.GILDEDIN_LOCAL_BASE_URL??'');
}
async function getLocal(url,expectedType){
  const response=await fetch(url,{redirect:'manual',cache:'no-store',credentials:'omit',headers:{'accept':expectedType==='html'?'text/html':'text/plain'},signal:AbortSignal.timeout(8000)});
  if(response.status!==200)throw Error(`LOCAL_HTTP_NOT_200: ${new URL(url).pathname} (${response.status})`);
  if(!(response.headers.get('content-type')??'').toLowerCase().includes(expectedType==='html'?'text/html':'text/plain')){
    throw Error(`LOCAL_CONTENT_TYPE_UNEXPECTED: ${new URL(url).pathname}`);
  }
  const reader=response.body?.getReader(); if(!reader)throw Error('LOCAL_BODY_NOT_READABLE');
  let total=0; const chunks=[];
  try{
    while(true){const {value,done}=await reader.read();if(done)break;total+=value.byteLength;
      if(total>512*1024)throw Error('LOCAL_HTML_OVER_READ_LIMIT');chunks.push(value);}
  } finally { reader.cancel().catch(()=>{}); }
  return Buffer.concat(chunks).toString('utf8');
}
async function main(){
  let origin;
  try{origin=localSmokeReady(process.env);}catch(e){console.error('BLOCKED: '+e.message);process.exitCode=2;return;}
  const chromium=process.env.CHROMIUM_PATH||'/usr/bin/chromium';
  if(!existsSync(chromium)){console.error('BLOCKED: Chromium not installed at configured path');process.exitCode=2;return;}
  try{
    const homepage=await getLocal(origin+'/','html');
    await getLocal(origin+'/robots.txt','text');
    if(!/<main\b/i.test(homepage)||!/<h1\b/i.test(homepage))throw Error('LOCAL_SERVER_HTML_SEMANTIC_SHELL_MISSING');
    // Force all non-local HTTP requests through an unreachable local proxy. Even if
    // hostile fixture HTML references a real remote image/font, Chromium cannot fetch it.
    const base=['--headless','--no-sandbox','--disable-gpu','--no-first-run','--disable-background-networking',
      '--disable-extensions','--disable-sync','--disable-default-apps','--incognito',
      '--proxy-server=http://127.0.0.1:9','--proxy-bypass-list=localhost;127.0.0.1','--dump-dom'];
    for(const label of ['no-javascript','reduced-motion','mobile-small']){
      const flags=label==='no-javascript'?['--disable-javascript']:label==='reduced-motion'?['--force-prefers-reduced-motion=reduce']:['--window-size=320,800'];
      const profile=mkdtempSync(join(tmpdir(),'gildedin-browser-smoke-'));
      try {
        const dom=execFileSync(chromium,[...base,...flags,`--user-data-dir=${profile}`,origin+'/'],
          {encoding:'utf8',timeout:12000,maxBuffer:1024*1024,env:{...process.env,HOME:profile}});
        if(!/<main\b/i.test(dom)||!/<h1\b/i.test(dom))throw Error(`LOCAL_${label.toUpperCase().replace(/-/g,'_')}_DOM_MISSING`);
      } finally { rmSync(profile,{recursive:true,force:true}); }
    }
    console.log('PASS: explicit, anonymous localhost HTML/robots and 3 Chromium semantic smoke renders.');
    console.log('NOT ACCEPTANCE: no authenticated editor flows, screen-reader manual checks, axe audit, Lighthouse, field Core Web Vitals, real DNS/TLS or provider proof.');
  }catch(e){console.error('BLOCKED: localhost browser smoke not demonstrated: '+String(e?.message??e).slice(0,220));process.exitCode=2;}
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url))await main();
