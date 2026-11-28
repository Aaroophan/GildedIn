import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {parseMediaIntent,parseImageSettings,reservedPhysicalBytes,conservativePdfScreen,
  safePrivateMediaKey,safeMediaResponseHeaders,MediaDenied} from '../../src/domain/media/contracts.ts';
import {opaqueMediaUuid} from '../../src/infrastructure/media/crypto.ts';
import {MemoryPrivateObjectStore} from '../../src/infrastructure/media/private-store.ts';
import {RestrictiveMediaProcessor} from '../../src/infrastructure/media/processor.ts';
const invalid=(code:string)=>(e:unknown)=>e instanceof MediaDenied&&e.code===code;
const proposed=(mimeType:string,bytes:number,name='avatar.png')=>({mimeType,bytes,name});
const image=(values:Record<string,unknown>={})=>({altText:'A synthetic portrait',decorative:false,crop:'square',
  focal:{x:0.5,y:0.7},...values});

test('12.2 approved raster and PDF proposal types are exact',()=>{
  assert.equal(parseMediaIntent(proposed('image/png',100)).kind,'image');
  assert.equal(parseMediaIntent(proposed('image/jpeg',100,'portrait.jpeg')).mimeType,'image/jpeg');
  assert.equal(parseMediaIntent(proposed('image/webp',100,'portrait.webp')).kind,'image');
  assert.equal(parseMediaIntent(proposed('application/pdf',100,'resume.pdf')).kind,'resume_pdf');
});
test('12.2 oversize, zero, negative, floating and fake-size inputs are denied before storage',()=>{
  for(const bytes of [0,-1,1.5,1048577,Number.NaN,Infinity])
    assert.throws(()=>parseMediaIntent(proposed('image/png',bytes as number)),invalid('MEDIA_FILE_LIMIT'));
  assert.throws(()=>parseMediaIntent(proposed('application/pdf',2097153,'resume.pdf')),invalid('MEDIA_FILE_LIMIT'));
  assert.throws(()=>parseMediaIntent(proposed('image/png','100' as unknown as number)),invalid('MEDIA_INVALID'));
  assert.ok(reservedPhysicalBytes('image',100)>100);
});
test('12.2 rejects JS, SVG, mismatched extensions and unknown fields',()=>{
  for(const mime of ['image/svg+xml','text/html','application/javascript','image/gif'])
    assert.throws(()=>parseMediaIntent(proposed(mime,100)),invalid('MEDIA_UNSAFE'));
  for(const name of ['..','/etc/passwd','a\\b.png','.hidden.png','bad\u0000.png','file.pdf','a.png.exe'])
    assert.throws(()=>parseMediaIntent(proposed('image/png',100,name)),invalid('MEDIA_INVALID'));
  assert.throws(()=>parseMediaIntent({...proposed('image/png',100),ownerAccountId:'attacker'}),invalid('MEDIA_INVALID'));
});
test('12.6 image metadata requires meaningful alt or explicit decorative choice',()=>{
  assert.deepEqual(parseImageSettings(image()).focal,{x:0.5,y:0.7});
  assert.equal(parseImageSettings(image({decorative:true})).altText,'');
  for(const bad of [image({altText:''}),image({focal:{x:1.1,y:0}}),image({crop:'url(javascript:1)'}),
    image({decorative:'yes'}),image({altText:'<img>\n'})])
    assert.throws(()=>parseImageSettings(bad),invalid('MEDIA_INVALID'));
});
test('12.3 staged storage never permits traversal or user-chosen path prefixes',()=>{
  for(const key of ['../../secret','media/../../../secrets','public/abc','media/a/b',
    'staging/abc','media/12345678-1234-4123-8123-123456789012/fail'])
    assert.throws(()=>safePrivateMediaKey(key),invalid('MEDIA_UNSAFE'));
  assert.equal(safePrivateMediaKey('media/12345678-1234-4123-8123-123456789012/thumb').startsWith('media/'),true);
});
test('12.4 PDF screen rejects active objects, encryption, embedded scripts, obfuscated names',()=>{
  const base='%PDF-1.4\n1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj\n2 0 obj << /Type /Pages /Count 0 >> endobj\nxref\n0 1\n0000000000 65535 f \ntrailer << /Root 1 0 R >>\nstartxref\n114\n%%EOF\n';
  const pdf=(t:string)=>new TextEncoder().encode(t);
  assert.doesNotThrow(()=>conservativePdfScreen(pdf(base)));
  for(const marker of ['/JavaScript','/J#61vaScript','/OpenAction','/AA','/Launch','/ObjStm','/Encrypt',
    '/XFA','/EmbeddedFile','/URI','/RichMedia'])
    assert.throws(()=>conservativePdfScreen(pdf(base.replace('endobj',marker+' endobj'))),invalid('MEDIA_UNSAFE'));
  assert.throws(()=>conservativePdfScreen(pdf('<html><script>alert(1)</script></html>')),invalid('MEDIA_UNSAFE'));
  assert.throws(()=>conservativePdfScreen(pdf(base.slice(0,-12))),invalid('MEDIA_UNSAFE'));
});
test('12.3 processor rejects script disguised as PNG without a decoder call',async()=>{
  const processor=new RestrictiveMediaProcessor();
  await assert.rejects(processor.normalize('image','image/png',new TextEncoder().encode('<svg onload=alert(1)>')),
    invalid('MEDIA_UNSAFE'));
});
test('12.9 no-store and anti-sniffing for protected and policy-filtered public delivery',()=>{
  const h=safeMediaResponseHeaders('application/pdf','attachment');
  assert.equal(h['X-Content-Type-Options'],'nosniff');assert.match(h['Content-Disposition'],/^attachment;/);
  assert.match(h['Content-Security-Policy'],/sandbox/);assert.match(h['Cache-Control'],/no-store/);
  assert.equal(safeMediaResponseHeaders('image/webp','inline',true)['Cache-Control'],'no-store');
  assert.match(safeMediaResponseHeaders('application/pdf','inline')['Content-Disposition'],/^attachment;/);
  assert.throws(()=>safeMediaResponseHeaders('text/html','inline'),invalid('MEDIA_UNSAFE'));
});
test('12.2 stable reservation identity for retry but different account has different ID',()=>{
  assert.equal(opaqueMediaUuid('reservation:owner:key'),opaqueMediaUuid('reservation:owner:key'));
  assert.notEqual(opaqueMediaUuid('reservation:owner:key'),opaqueMediaUuid('reservation:other:key'));
});
test('12.3 local fake provider denies reads and deletes on provider failure',async()=>{
  const store=new MemoryPrivateObjectStore(),key='staging/12345678-1234-4123-8123-123456789012';
  await store.put(key,new Uint8Array([1,2,3]));assert.deepEqual(await store.get(key,3),new Uint8Array([1,2,3]));
  store.failRead=true;await assert.rejects(store.get(key,3),invalid('MEDIA_UNAVAILABLE'));
  store.failRead=false;store.failDelete=true;await assert.rejects(store.delete(key),invalid('MEDIA_UNAVAILABLE'));
  assert.ok(store.objects.has(key));
});
test('12.3 real image metadata stripping uses Sharp and does not persist raw EXIF/code',()=>{
  const source=readFileSync('src/infrastructure/media/processor.ts','utf8');
  assert.match(source,/\.rotate\(\)\.resize\(/);assert.match(source,/\.webp\(/);
  assert.match(source,/limitInputPixels/);assert.doesNotMatch(source,/withMetadata\(/);
});
