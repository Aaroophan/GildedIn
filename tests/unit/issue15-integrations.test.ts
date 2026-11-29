/** Issue 15: entirely synthetic network, no external connections or production data. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {safeExternalUrl,parseFeedSource,feedUrl,parseSelectedArticles,parseSelectedArticle,
  parseGithubRepo,parseGithubMetadata,parseGithubSnapshots,parseEmbed,IntegrationDenied} from '../../src/domain/integrations/feed.ts';
import {parseArticleFeed} from '../../src/domain/integrations/xml.ts';
import {isPublicAddress,approvedDns,boundedRemoteGet,MAX_REMOTE_BYTES} from '../../src/infrastructure/remote/safe-fetch.ts';
import type {RemoteTransport,RemoteResponse,ResolvedAddress} from '../../src/infrastructure/remote/safe-fetch.ts';
const url='https://author.example.org/posts/hello';
const article=()=>({contentId:randomUUID(),externalId:'a'.repeat(64),title:'Safe technical writing',
  excerpt:'A short summary',canonicalUrl:url,sourceLabel:'Owner supplied',source:'manual' as const,
  visible:true,searchEligible:true});
const xml=`<?xml version="1.0"?><rss version="2.0"><channel><title>Writings</title><item>
  <title>Safe title</title><link>${url}</link><description><![CDATA[<p>Build and ship</p><script>leak()</script>]]></description>
  <pubDate>Thu, 01 Jan 2026 00:00:00 GMT</pubDate></item></channel></rss>`;
const atom=`<feed xmlns="http://www.w3.org/2005/Atom"><title>Technical notes</title><entry>
  <title>Engineering note</title><link rel="alternate" href="${url}"/>
  <summary>&lt;b&gt;Safe&lt;/b&gt; with details</summary><updated>2026-01-01T00:00:00Z</updated></entry></feed>`;
const ip:ResolvedAddress={address:'8.8.8.8',family:4};
const ok=(body=xml,contentType='application/rss+xml'):RemoteResponse=>({status:200,contentType,body:new TextEncoder().encode(body)});
const transport=(response:(target:URL)=>RemoteResponse,resolved:ResolvedAddress[]=[ip])=>{
  const log:{dns:string[];tcp:string[]}={dns:[],tcp:[]};
  const handler:RemoteTransport={resolve:async(host)=>{log.dns.push(host);return resolved;},
    send:async(target,address)=>{log.tcp.push(address.address);return response(target);}};
  return {handler,log};
};
const denied=(code?:string)=>(e:unknown)=>e instanceof IntegrationDenied&&(!code||e.code===code);
test('15.1 one typed feed source and correct normalized Medium URL',()=>{
  assert.deepEqual(parseFeedSource({kind:'medium_username',configuredSource:'TechWriter_42',enabled:true}),
    {kind:'medium_username',configuredSource:'TechWriter_42',enabled:true});
  assert.equal(feedUrl({kind:'medium_username',configuredSource:'TechWriter_42',enabled:true}),
    'https://medium.com/feed/@TechWriter_42');
  assert.equal(parseFeedSource({kind:'rss_url',configuredSource:'https://author.example.org/rss',enabled:false}).enabled,false);
});
test('15.1 invalid feed configurations and unknown additional keys rejected',()=>{
  for(const value of [null,{kind:'medium_username',configuredSource:'@owner',enabled:true},
    {kind:'medium_username',configuredSource:'one word',enabled:true},
    {kind:'rss_url',configuredSource:'http://author.example.org/feed',enabled:true},
    {kind:'rss_url',configuredSource:url,enabled:'true'},
    {kind:'rss_url',configuredSource:url,enabled:true,providerPassword:'secret'}])
    assert.throws(()=>parseFeedSource(value),denied('INVALID_INPUT'));
});
test('15.2 encoded local destinations, alternate IP formats, credentials and nonstandard ports rejected',()=>{
  const invalid=['http://author.example.org/rss','https://localhost/rss','https://127.0.0.1',
    'https://127.1','https://0x7f000001','https://0177.0.0.1','https://169.254.169.254/latest',
    'https://[::1]/','https://[fc00::1]/','https://metadata.google.internal/status',
    'https://x.local:443/feed','https://example.org:4443/feed','https://u:pw@github.com/feed',
    'https://author.example.org/feed#hidden','javascript:alert(1)','file:///etc/passwd',
    'https://author.example.org./feed','https://-invalid.example.org/feed',
    'https://evil..example.org/feed'];
  for(const candidate of invalid)assert.throws(()=>safeExternalUrl(candidate),denied('INVALID_INPUT'),candidate);
  assert.equal(safeExternalUrl(url),url);
});
test('15.2 disallow local, metadata, benchmark and reserved IP ranges; permit global unicast',()=>{
  for(const address of ['0.0.0.0','10.1.2.3','127.0.0.1','169.254.169.254','172.16.5.1',
    '192.168.1.1','100.64.2.1','198.18.0.1','192.0.2.2','198.51.100.1','203.0.113.99',
    '224.0.0.2','255.255.255.255','::1','::','fe80::1','fc00::1','::ffff:127.0.0.1',
    '2001:db8::123','2001:0::1','2001:10::5'])
    assert.equal(isPublicAddress(address),false,address);
  for(const address of ['1.1.1.1','8.8.8.8','2606:4700:4700::1111'])
    assert.equal(isPublicAddress(address),true,address);
});
test('15.2 mixed DNS answers deny before connecting, even if one is public',()=>{
  assert.throws(()=>approvedDns([ip,{address:'127.0.0.1',family:4}]),denied('SYNC_DISABLED'));
  assert.throws(()=>approvedDns([]),denied('SYNC_DISABLED'));
  assert.deepEqual(approvedDns([ip]),ip);
});
test('15.2 pinned HTTPS transport is called only with approved public addresses',async()=>{
  const mock=transport(()=>ok());
  const data=await boundedRemoteGet('https://author.example.org/feed.xml','xml',{transport:mock.handler});
  assert.equal(data.length>30,true);assert.deepEqual(mock.log.dns,['author.example.org']);
  assert.deepEqual(mock.log.tcp,['8.8.8.8']);
});
test('15.2 private DNS answer never reaches transport.send',async()=>{
  const mock=transport(()=>ok(),[{address:'169.254.169.254',family:4}]);
  await assert.rejects(boundedRemoteGet('https://author.example.org/feed','xml',{transport:mock.handler}),
    denied('SYNC_DISABLED'));
  assert.deepEqual(mock.log.tcp,[]);
});
test('15.2 redirect to loopback IP rejected without second connection',async()=>{
  const mock=transport(()=>({status:302,contentType:'text/xml',location:'https://127.0.0.1/private',body:new Uint8Array()}));
  await assert.rejects(boundedRemoteGet('https://author.example.org/feed','xml',{transport:mock.handler}),
    denied('INVALID_INPUT'));
  assert.equal(mock.log.tcp.length,1);
});
test('15.2 redirects re-resolve every new host and fail on mixed DNS',async()=>{
  let calls=0,sendCalls=0;
  const handler:RemoteTransport={resolve:async()=>++calls===1?[ip]:[ip,{address:'10.0.0.2',family:4}],
    send:async()=>{sendCalls++;return {status:302,contentType:'text/xml',location:'https://other.example.org/rss',body:new Uint8Array()};}};
  await assert.rejects(boundedRemoteGet('https://author.example.org/feed','xml',{transport:handler}),denied('SYNC_DISABLED'));
  assert.equal(sendCalls,1);assert.equal(calls,2);
});
test('15.2 HTTP redirects are bounded to two hops',async()=>{
  const mock=transport(()=>({status:302,contentType:'text/xml',location:'https://author.example.org/feed',body:new Uint8Array()}));
  await assert.rejects(boundedRemoteGet('https://author.example.org/feed','xml',{transport:mock.handler}),denied('REMOTE_UNAVAILABLE'));
  assert.equal(mock.log.tcp.length,3);
});
test('15.2 oversized, wrong-type and HTTP failure responses are refused',async()=>{
  for(const response of [ok('<rss/>','text/html'),ok('X'.repeat(MAX_REMOTE_BYTES+1)),
    {status:429,contentType:'application/rss+xml',body:new Uint8Array()}]){
    const mock=transport(()=>response);
    await assert.rejects(boundedRemoteGet('https://author.example.org/feed','xml',{transport:mock.handler}),
      denied('REMOTE_UNAVAILABLE'));
  }
});
test('15.3 safe RSS and Atom metadata parsed without returning script or raw HTML',()=>{
  const rss=parseArticleFeed(xml,'https://author.example.org/rss');
  assert.equal(rss.length,1);assert.equal(rss[0].title,'Safe title');
  assert.equal(rss[0].excerpt.includes('Build and ship'),true);
  assert.equal(rss[0].excerpt.includes('leak()'),false);
  assert.match(rss[0].externalId,/^[a-f0-9]{64}$/);
  const atomItems=parseArticleFeed(atom,'https://author.example.org/atom');
  assert.equal(atomItems.length,1);assert.match(atomItems[0].excerpt,/Safe/);
  assert.equal(atomItems[0].canonicalUrl,url);
});
test('15.3 XXE DTD, unterminated tags, unsupported roots and excessive bytes fail closed',()=>{
  for(const sample of [
    '<!DOCTYPE foo [<!ENTITY xxe SYSTEM "file:///etc/passwd">]><rss><channel/></rss>',
    '<rss><channel><item></rss>',
    '<html><body>Not a feed</body></html>',
    '<rss>'+('A'.repeat(132000))+'</rss>'])
    assert.throws(()=>parseArticleFeed(sample,'https://author.example.org/rss'),denied('REMOTE_UNAVAILABLE'));
  assert.throws(()=>parseArticleFeed('<rss><channel><item><title>bad &steal;</title><link>https://author.example.org/a</link></item></channel></rss>',
    'https://author.example.org/rss'),denied('REMOTE_UNAVAILABLE')); 
});
test('15.3 duplicate and unsafe links are excluded',()=>{
  const xmlData=`<rss><channel><item><title>One</title><link>${url}</link></item>
    <item><title>Two</title><link>${url}</link></item>
    <item><title>Unsafe</title><link>javascript:alert(1)</link></item></channel></rss>`;
  assert.equal(parseArticleFeed(xmlData,'https://author.example.org/rss').length,1);
});
test('15.3 RSS results never exceed 20 entries',()=>{
  const data=`<rss><channel>${Array.from({length:32},(_,i)=>`<item><title>T${i}</title><link>https://author.example.org/p/${i}</link></item>`).join('')}</channel></rss>`;
  assert.equal(parseArticleFeed(data,'https://author.example.org/rss').length,20);
});
test('15.4 manual links require stable content ID, allowlist flags and strict duplicates',()=>{
  const a=article();assert.deepEqual(parseSelectedArticle(a),a);
  assert.deepEqual(parseSelectedArticles([a]),[a]);
  assert.throws(()=>parseSelectedArticles([a,{...a,contentId:randomUUID()}]),denied());
  assert.throws(()=>parseSelectedArticles([a,{...a,canonicalUrl:'https://author.example.org/else'}]),denied());
  assert.throws(()=>parseSelectedArticles([a,{...a,visible:'true'}]),denied());
  assert.throws(()=>parseSelectedArticles([a,{...a,unsafeHtml:'<script/>'}]),denied());
});
test('15.4 article count limit is 20 total manual and feed selections',()=>{
  const many=Array.from({length:21},(_,i)=>({...article(),canonicalUrl:`https://author.example.org/${i}`}));
  assert.throws(()=>parseSelectedArticles(many),denied());
});
test('15.7 GitHub repo URL grammar rejects private API endpoints and lookalikes',()=>{
  const repo=parseGithubRepo('https://github.com/SampleOwner/Public-Repo');
  assert.equal(repo.repoKey,'sampleowner/public-repo');
  for(const x of ['https://github.com.evil.example.org/user/repo','https://github.com/user/repo/issues',
    'https://api.github.com/repos/user/repo','https://github.com/user/repo?access_token=secret',
    'https://github.com/user/../private','https://github.com/user/repo#private'])
    assert.throws(()=>parseGithubRepo(x),denied());
});
test('15.7 GitHub metadata rejects private repos and strips remote markup',()=>{
  const repo=parseGithubRepo('https://github.com/owner/public-repo');
  const raw={private:false,full_name:'owner/public-repo',html_url:repo.canonicalUrl,
    name:'Public-Repo<script>evil()</script>',description:'<img src=x onerror=alert(1)>Safe',language:'TypeScript'};
  const parsed=parseGithubMetadata(raw,repo,'2026-11-29T00:00:00.000Z');
  assert.equal(parsed.title.includes('evil'),false);assert.equal(parsed.description.includes('onerror'),false);
  assert.equal(parsed.description.includes('Safe'),true);
  assert.throws(()=>parseGithubMetadata({...raw,private:true},repo,parsed.fetchedAt),denied('REMOTE_UNAVAILABLE'));
  assert.deepEqual(parseGithubSnapshots([parsed]),[parsed]);
  assert.throws(()=>parseGithubSnapshots([parsed,parsed]),denied());
});
test('15.9 only approved YouTube links become strictly typed consent-required embed',()=>{
  const good=parseEmbed({url:'https://www.youtube.com/watch?v=dQw4w9WgXcQ',title:'An original video'});
  assert.equal(good.embedUrl,'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ');
  for(const bad of ['https://www.youtube.com.evil.example.org/watch?v=dQw4w9WgXcQ',
    '<iframe src="https://youtube.com"></iframe>',
    'https://www.youtube.com/watch?v=too-short',
    'https://evil.example.org/embed/dQw4w9WgXcQ'])
    assert.throws(()=>parseEmbed({url:bad,title:'bad'}),denied());
});
