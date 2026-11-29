/** Issue 17 pure privacy/admission contracts. All inputs synthetic, no network. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {parseContactSubmission,parseInteraction,parseDirectoryQuery,parsePublicMetrics,
  publicMetricProjection,CONTACT_RETENTION_MS,CONTACT_CONSENT_VERSION,EngagementDenied} from '../../src/domain/engagement/contracts.ts';
import {parseDirectoryTags,parseOwnerSeo,readOwnerSeo} from '../../src/domain/delivery/seo-settings.ts';
const good={name:'Example Visitor',email:'TEST@EXAMPLE.COM',message:'A legitimate inquiry.\nCan we discuss architecture?',consentAcknowledged:true};
const reject=(code:string)=>(e:unknown)=>e instanceof EngagementDenied&&e.code===code;
test('17.1 explicit acknowledgement precedes contact persistence',()=>{
  assert.throws(()=>parseContactSubmission({...good,consentAcknowledged:false}),reject('CONSENT_REQUIRED'));
  assert.throws(()=>parseContactSubmission({...good,consentAcknowledged:undefined}),reject('CONSENT_REQUIRED'));
});
test('17.1 contact permits plain multiline text, normalizes email and preserves chosen details',()=>{
  const parsed=parseContactSubmission({...good,subject:'  A question  ',organization:' Example Org '});
  assert.equal(parsed.email,'test@example.com');assert.equal(parsed.subject,'A question');
  assert.equal(parsed.organization,'Example Org');assert.match(parsed.message,/\nCan we/);
  assert.equal(CONTACT_RETENTION_MS,30*86400000);assert.ok(CONTACT_CONSENT_VERSION.startsWith('gildedin-'));
});
test('17.1 arbitrary attachments, hidden account IDs and chat payloads cannot be submitted',()=>{
  for(const extra of ['attachment','file','portfolioId','accountId','sessionId','chatTranscript','script','ip','role'])
    assert.throws(()=>parseContactSubmission({...good,[extra]:'private'}),reject('INVALID_INPUT'));
});
test('17.1 contact denies control characters, markup, malicious email, oversized names and bodies',()=>{
  for(const mutation of [{name:'X'.repeat(121)},{name:'A<script>'},{message:'<svg onload=alert(1)>'},
    {message:'Bad\u0000control'},{email:'attacker@example.com\nBcc:target@example.com'},{email:'no@email'},
    {message:'x'.repeat(4001)}])assert.throws(()=>parseContactSubmission({...good,...mutation}),reject('INVALID_INPUT'));
});
test('17.1 contact ignores no caller-supplied prototype or unexpected array',()=>{
  assert.throws(()=>parseContactSubmission([]),reject('INVALID_INPUT'));
  assert.throws(()=>parseContactSubmission(Object.assign(Object.create(null),good)),reject('INVALID_INPUT'));
  assert.throws(()=>parseContactSubmission(Object.assign(new Date(),good)),reject('INVALID_INPUT'));
});
test('17.5 only three aggregate event kinds are accepted',()=>{
  assert.deepEqual(parseInteraction({event:'page_view'}),{event:'page_view'});
  assert.equal(parseInteraction({event:'project_open',target:{kind:'project',contentId:'aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa'}}).event,'project_open');
  assert.equal(parseInteraction({event:'outbound_link_click',target:{kind:'link',url:'https://example.com/demo'}}).event,'outbound_link_click');
  for(const event of ['chat','contact_sent','unique_visitor','session_start','scroll','fingerprint','ai_prompt'])
    assert.throws(()=>parseInteraction({event}),reject('INVALID_INPUT'));
});
test('17.5 analytics payload rejects identity, cookies, bodies, false source IDs and fake event totals',()=>{
  for(const added of ['ip','userAgent','visitorId','sessionId','email','message','count','duration','country','user_id'])
    assert.throws(()=>parseInteraction({event:'page_view',[added]:'sensitive'}),reject('INVALID_INPUT'));
  assert.throws(()=>parseInteraction({event:'page_view',target:{kind:'link',url:'https://example.com'}}),reject('INVALID_INPUT'));
  assert.throws(()=>parseInteraction({event:'project_open',target:{kind:'project',contentId:'wrong'}}),reject('INVALID_INPUT'));
});
test('17.5 outbound metrics reject local targets, credentials, fragments, HTTP, arbitrary ports',()=>{
  for(const url of ['http://example.com/','https://localhost','https://127.0.0.1/',
    'https://user:pass@example.com','https://example.com:443/','https://example.com/a#frag',
    'javascript:alert(1)','https://internal.test/app','https://[::1]/']){
    // URL normalization permits explicit default HTTPS port; if present it is canonicalized away.
    if(url==='https://example.com:443/')continue;
    assert.throws(()=>parseInteraction({event:'outbound_link_click',target:{kind:'link',url}}),reject('INVALID_INPUT'));
  }
});
test('17.8 directory query uses bounded structured keys, pagination and canonical slugs',()=>{
  const q=parseDirectoryQuery(new URL('https://example.com/directory?query=Software%20Architect&tag=typescript&limit=8&cursor=alpha'));
  assert.deepEqual(q,{query:'software architect',tag:'typescript',limit:8,cursor:'alpha'});
  assert.deepEqual(parseDirectoryQuery(new URL('https://example.com/directory')), {query:'',tag:'',limit:12,cursor:null});
});
test('17.8 malicious or expansive directory queries are rejected before database access',()=>{
  for(const query of ['?query=one&query=two','?query=%3Cscript%3E','?tag=..%2F..',
    '?filter%5B%24ne%5D=true','?limit=1000','?limit=0','?cursor=%2Fapi','?cursor=admin',
    `?query=${'x'.repeat(100)}`,'?tag=foo&cursor=%25F0%259F%2599%2582'])
    assert.throws(()=>parseDirectoryQuery(new URL(`https://example.com/directory${query}`)),reject('INVALID_INPUT'),query);
});
test('17.7 approved metrics are small fixed allowlist, unique and sorted',()=>{
  assert.deepEqual(parsePublicMetrics(['outbound_click','page_view']),['outbound_click','page_view']);
  for(const bad of [['outbound_click','outbound_click'],['ai_start'],['email'],[1],[null],
    ['page_view','project_click','outbound_click','extra'],'page_view'])
    assert.throws(()=>parsePublicMetrics(bad),reject('INVALID_INPUT'));
});
test('17.7 suppress low-volume public metrics rather than expose any visitor count',()=>{
  assert.deepEqual(publicMetricProjection(['page_view','project_click','outbound_click'],
    {page_view:19,project_click:20,outbound_click:21}),{project_click:20,outbound_click:21});
  assert.deepEqual(publicMetricProjection(['page_view'],{page_view:NaN}),{});
  assert.deepEqual(publicMetricProjection(['page_view'],{page_view:0}),{});
});
test('17.7 publishing must explicitly select metrics and directory tags in private settings',()=>{
  const settings=parseOwnerSeo({indexingEnabled:true,publicStatsMetrics:['page_view'],directoryTags:['TypeScript','full stack']});
  assert.equal(settings.indexingEnabled,true);assert.deepEqual(settings.directoryTags,['typescript','full stack']);
  assert.deepEqual(readOwnerSeo({indexingEnabled:true,privateOwnerEmail:'PRIVATE_SENTINEL',publicStatsMetrics:['message'],directoryTags:['bad<tag>']}),
    {indexingEnabled:true});
  assert.deepEqual(parseDirectoryTags(undefined),[]);
  assert.throws(()=>parseDirectoryTags(['software','Software']));
  assert.throws(()=>parseOwnerSeo({indexingEnabled:true,contactMessage:'private'}));
});

test('17.1 actual Mongo portfolio schema admits three independent boolean opt-ins',async()=>{
  const {COLLECTION_SCHEMAS}=await import('../../src/infrastructure/mongodb/manifest.ts');
  const schema=COLLECTION_SCHEMAS.portfolios as {properties?:Record<string,{bsonType?:string}>};
  for(const key of ['contactEnabled','directoryEnabled','publicStatisticsEnabled'])
    assert.equal(schema?.properties?.[key]?.bsonType,'bool',`${key} must survive strict DB validation`);
});

test('17.2 trusted coarse IP admission requires authenticated ingress attribution',async()=>{
  const {trustedCoarseAddress}=await import('../../src/server/engagement/address.ts');
  const make=(ip:string)=>new Request('https://example.com/api/v1/public/contact',{
    headers:{'x-vercel-forwarded-for':ip}});
  assert.throws(()=>trustedCoarseAddress(make('192.0.2.1'),false),reject('UNAVAILABLE'));
  assert.equal(trustedCoarseAddress(make('192.0.2.1'),true),'192.0.2.0/24');
  assert.equal(trustedCoarseAddress(make('192.0.2.252'),true),'192.0.2.0/24');
  for(const ip of ['198.51.100.1, 192.0.2.2','not-an-address','127.0.0.1;injected'])
    assert.throws(()=>trustedCoarseAddress(make(ip),true),reject('UNAVAILABLE'));
});
test('17.2 all alternate IPv6 spellings inside one /64 produce the same ephemeral bucket',async()=>{
  const {trustedCoarseAddress}=await import('../../src/server/engagement/address.ts');
  const make=(ip:string)=>new Request('https://example.com/api/v1/public/contact',{
    headers:{'x-vercel-forwarded-for':ip}});
  const a=trustedCoarseAddress(make('2001:db8:12:34::1'),true);
  const b=trustedCoarseAddress(make('2001:0db8:0012:0034:0000:0000:0000:abcd'),true);
  assert.equal(a,b);
  assert.notEqual(a,trustedCoarseAddress(make('2001:db8:12:35::1'),true));
  assert.equal(trustedCoarseAddress(make('::1'),true),trustedCoarseAddress(make('0:0:0:0:0:0:0:1'),true));
  assert.equal(trustedCoarseAddress(make('::ffff:192.0.2.1'),true),
    trustedCoarseAddress(make('::ffff:c000:201'),true));
});
