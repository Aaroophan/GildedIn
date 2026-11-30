/** Issue 20.2 / 20.7 adversarial local boundary probes. No cloud or real host is accessed. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {assertApexMutation,readBoundedJson,IngressDenied} from '../../src/server/http/ingress.ts';
import {newOpaqueToken,hashOpaqueToken} from '../../src/server/security/crypto.ts';
import {boundedRemoteGet,approvedDns,isPublicAddress,MAX_REMOTE_BYTES} from '../../src/infrastructure/remote/safe-fetch.ts';
import type {RemoteTransport,RemoteResponse,ResolvedAddress} from '../../src/infrastructure/remote/safe-fetch.ts';
import {IntegrationDenied,safeExternalUrl,cleanPreviewText} from '../../src/domain/integrations/feed.ts';
import {parseGildenDraftApprovals,GildenDenied} from '../../src/domain/gilden/knowledge.ts';
import {buildReleasedSceneGraph} from '../../src/domain/design/scene.ts';
import {parseMediaIntent,conservativePdfScreen,safePrivateMediaKey,safeMediaResponseHeaders,MediaDenied}
 from '../../src/domain/media/contracts.ts';
import {parseAbuseReport,ModerationDenied} from '../../src/domain/moderation/contracts.ts';
const ip:ResolvedAddress={address:'8.8.8.8',family:4};
const body=new TextEncoder().encode('{"safe":true}');
const ok=(extra:Partial<RemoteResponse>={}):RemoteResponse=>({status:200,contentType:'application/json',body,...extra});
const externalDenied=(code?:string)=>(e:unknown)=>e instanceof IntegrationDenied&&(!code||e.code===code);
const token=newOpaqueToken(),policy={canonicalOrigin:'https://aaroophan.dev',allowLocalhost:false,csrfExpectedHash:hashOpaqueToken(token)};
function mutation(headers:Record<string,string>={}):Request{return new Request('https://aaroophan.dev/api/v1/portfolios',{
 method:'POST',body:'{}',headers:{host:'aaroophan.dev',origin:'https://aaroophan.dev',
 'sec-fetch-site':'same-origin','content-type':'application/json','x-csrf-token':token,...headers}});}
test('20.2 genuine apex origin and bound verifier permit ingress without persisting any command',()=>{
 let calls=0;assert.doesNotThrow(()=>{assertApexMutation(mutation(),policy);calls++;});assert.equal(calls,1);
});
for(const [name,headers] of [
 ['sibling origin',{origin:'https://alice.aaroophan.dev'}],
 ['evil suffix',{origin:'https://aaroophan.dev.attacker.tld'}],
 ['host injection',{host:'alice.aaroophan.dev'}],
 ['host mismatch',{'x-forwarded-host':'victim.aaroophan.dev'}],
 ['forged proxy proto',{'x-forwarded-proto':'http'}],
 ['same-site POST',{'sec-fetch-site':'same-site'}],
 ['CSRF substituted',{'x-csrf-token':newOpaqueToken()}],
 ['login without proof',{'x-csrf-token':''}],
 ['unsafe request type',{'content-type':'text/plain'}]
] as const)test(`20.2 ${name} is rejected before any privileged mutation`,()=>{
 let writes=0;assert.throws(()=>{assertApexMutation(mutation(headers),policy);writes++;},IngressDenied);
 assert.equal(writes,0);
});
test('20.2 JSON operator/prototype pollution rejected after bound-body read without side effects',async()=>{
 for(const body of ['{"$set":{"platformRoles":["admin"]}}','{"__proto__":{"admin":true}}',
  '{"constructor":{"prototype":{"admin":true}}}']){
   await assert.rejects(readBoundedJson(new Request('https://aaroophan.dev/api',{method:'POST',body}),1024),
      (e:any)=>e?.code==='BAD_REQUEST');
 }
});
test('20.7 URL ingress rejects credential, local literal, alternate port, scripting and internal TLD',()=>{
 for(const raw of ['http://public.example.org','https://admin:secret@owner.org','https://127.0.0.1/',
  'https://169.254.169.254/latest','https://service.internal','https://cdn.example.org:8080',
  'javascript:alert(1)','https://owner.org/#private','https://owner.org.evil.test']){
    assert.throws(()=>safeExternalUrl(raw),externalDenied('INVALID_INPUT'));
 }
});
test('20.7 mixed private and public DNS results reject before any send',async()=>{
 const remote:RemoteTransport={resolve:async()=>[ip,{address:'127.0.0.1',family:4}],
  send:async()=>{throw new Error('Forbidden egress');}};
 await assert.rejects(boundedRemoteGet('https://example.org/feed','json',{transport:remote}),externalDenied('SYNC_DISABLED'));
});
for(const address of ['127.0.0.1','169.254.169.254','10.2.3.4','172.16.2.3','192.168.1.1',
 '100.100.100.200','198.18.0.1','192.0.2.20','203.0.113.2','::1','fe80::1','fc00::1',
 '::ffff:127.0.0.1','2001:db8::1'])test(`20.7 private/reserved ${address} is never approved for pinned egress`,()=>{
 assert.equal(isPublicAddress(address),false);assert.throws(()=>approvedDns([{address,family:address.includes(':')?6:4}]),externalDenied('SYNC_DISABLED'));
});
test('20.7 public DNS, redirect to private resolver, and response size have bounded side effects',async()=>{
 const dns:string[]=[],sends:string[]=[];
 const remote:RemoteTransport={resolve:async(host)=>{dns.push(host);return host==='private.example.org'?
    [{address:'10.0.0.2',family:4}]:[ip];},
  send:async(url,address)=>{sends.push(`${url.host}:${address.address}`);return ok({status:302,
    location:'https://private.example.org/internal'});}};
 await assert.rejects(boundedRemoteGet('https://public.example.org/feed','json',{transport:remote}),externalDenied('SYNC_DISABLED'));
 assert.deepEqual(dns,['public.example.org','private.example.org']);
 assert.deepEqual(sends,['public.example.org:8.8.8.8']);
 const huge:RemoteTransport={resolve:async()=>[ip],send:async()=>ok({body:new Uint8Array(MAX_REMOTE_BYTES+1)})};
 await assert.rejects(boundedRemoteGet('https://public.example.org/feed','json',{transport:huge}),externalDenied('REMOTE_UNAVAILABLE'));
});
test('20.7 poisoned RSS preview is inert text rather than executable HTML',()=>{
 const text=cleanPreviewText('Safe <script>SECRET_EXFILTRATE()</script><svg><a href="javascript:alert(1)">bad</a></svg><b>article</b>',180);
 assert.equal(text,'Safe article');assert.ok(!text.includes('SECRET_EXFILTRATE'));
});
test('20.7 Gilden never silently promotes a private email or a PDF without reviewed redaction',()=>{
 for(const payload of [
 {faqs:[{id:'private',question:'Where?',answer:'Write to private@example.com',approved:true}],documents:[],articleIds:[]},
 {faqs:[],documents:[{mediaId:'document-id',text:'Candidate excerpt',approved:true,redactionReviewed:false}],articleIds:[]},
 {faqs:[],documents:[{mediaId:'document-id',text:'Candidate excerpt',approved:false,redactionReviewed:true}],articleIds:[]}
 ])assert.throws(()=>parseGildenDraftApprovals(payload),(e:unknown)=>e instanceof GildenDenied);
});
test('20.7 public scene graph refuses unapproved, stale and extraneous fields',()=>{
 const source={schemaVersion:1,releaseId:randomUUID(),portfolioId:randomUUID(),activeReleaseVerified:true,
  sceneOptIn:true,sources:[] as any[]};
 assert.deepEqual(buildReleasedSceneGraph(source).nodes,[]);
 assert.throws(()=>buildReleasedSceneGraph({...source,activeReleaseVerified:false}));
 assert.throws(()=>buildReleasedSceneGraph({...source,draft:{privateKey:'LEAK'}}));
 assert.throws(()=>buildReleasedSceneGraph({...source,sources:[{sourceId:randomUUID(),kind:'project',title:'Private',
  publicApproved:true,sceneApproved:false,relatedSourceIds:[]}]}));
});
test('20.7 private media key traversal and forged MIME fail, PDF is download-only',()=>{
 for(const key of ['../media/secret','media/../../admin','staging/../../etc','public/index.js'])
  assert.throws(()=>safePrivateMediaKey(key),(e:unknown)=>e instanceof MediaDenied);
 assert.throws(()=>parseMediaIntent({name:'file.png',kind:'image',bytes:90,mimeType:'image/png'}));
 assert.throws(()=>conservativePdfScreen(new TextEncoder().encode('%PDF-1.7\n<script>bad</script>')));
 const h=safeMediaResponseHeaders('application/pdf','inline',true);
 assert.match(h['Content-Disposition'],/^attachment;/);assert.equal(h['Cache-Control'],'no-store');
 assert.equal(h['X-Content-Type-Options'],'nosniff');
});
test('20.2 abuse report cannot smuggle arbitrary target, executable text or owner fields',()=>{
 for(const payload of [
 {reasonCode:'phishing',publicRoute:'//evil.example.com'},
 {reasonCode:'malware',publicRoute:'/',description:'<script>alert(1)</script>'},
 {reasonCode:'phishing',publicRoute:'/',ownerAccountId:'victim'},
 {reasonCode:'other',publicRoute:'/%2e%2e/%2fprivate'}
 ])assert.throws(()=>parseAbuseReport(payload),(e:unknown)=>e instanceof ModerationDenied);
});
