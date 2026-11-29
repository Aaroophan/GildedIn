/** Issue 18 pure request contracts and deterministic ZIP archive attack probes. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {parseAbuseReport,parseAppeal,parseModerationCommand,parseReportResolution,
  parseReportId,parseItemId,ModerationDenied} from '../../src/domain/moderation/contracts.ts';
import {writePortableZip,archiveJson,archiveSha256} from '../../src/infrastructure/export-zip.ts';
const fails=(code:string)=>(e:unknown)=>e instanceof ModerationDenied&&e.code===code;
const report={reasonCode:'phishing',publicRoute:'/projects/technical-portfolio',description:'This URL tries to steal credentials.'};
const moderation={action:'apply',scope:'portfolio',effect:'suspend',reasonCode:'phishing',expectedSecurityVersion:1};
test('18.2 valid public report emits only allowlisted safe facts',()=>{
 assert.deepEqual(parseAbuseReport(report),report);
 assert.deepEqual(parseAbuseReport({...report,description:''}),{reasonCode:report.reasonCode,publicRoute:report.publicRoute});
});
for(const [name,payload] of [
 ['cross-site URL',{...report,publicRoute:'https://evil.example'}],
 ['protocol-relative',{...report,publicRoute:'//evil.example'}],
 ['encoded slash',{...report,publicRoute:'/%2fprivate'}],
 ['unknown route',{...report,publicRoute:'/private/draft'}],
 ['unexpected field',{...report,actorRole:'admin'}],
 ['HTML payload',{...report,description:'<script>alert(1)</script>'}],
 ['control character',{...report,description:'line\u0000'}],
 ['overlength',{...report,description:'a'.repeat(501)}],
 ['invalid reason',{...report,reasonCode:'force_admin'}],
 ['array payload',[report]],
 ['null payload',null]
] as const) test(`18.2 rejects ${name}`,()=>assert.throws(()=>parseAbuseReport(payload),fails('INVALID_INPUT')));
test('18.2 reject inherited/prototype pollution on command',()=>{
 const raw=Object.assign(Object.create({admin:true}),report);
 assert.throws(()=>parseAbuseReport(raw),fails('INVALID_INPUT'));
});
test('18.5 appeals require exact bounded text, cannot self-approve',()=>{
 assert.equal(parseAppeal({reasonCode:'review_requested',description:'I have reviewed the issue and removed the link.'}).reasonCode,'review_requested');
 assert.throws(()=>parseAppeal({reasonCode:'lift',description:'Please restore me now'}),fails('INVALID_INPUT'));
 assert.throws(()=>parseAppeal({reasonCode:'review_requested',description:'short'}),fails('INVALID_INPUT'));
});
test('18.3 expected securityVersion and scope cannot be omitted or forged',()=>{
 assert.deepEqual(parseModerationCommand(moderation,'portfolio'),moderation);
 assert.throws(()=>parseModerationCommand({...moderation,expectedSecurityVersion:-1},'portfolio'),fails('INVALID_INPUT'));
 assert.throws(()=>parseModerationCommand({...moderation,expectedSecurityVersion:'1'},'portfolio'),fails('INVALID_INPUT'));
 assert.throws(()=>parseModerationCommand({...moderation,scope:'content_item'},'portfolio'),fails('INVALID_INPUT'));
 assert.throws(()=>parseModerationCommand({...moderation,effect:'deny_ai'},'portfolio'),fails('INVALID_INPUT'));
 assert.throws(()=>parseModerationCommand({...moderation,admin:true},'portfolio'),fails('INVALID_INPUT'));
});
test('18.4 individual content moderation cannot apply whole-portfolio suspension',()=>{
 assert.equal(parseModerationCommand({...moderation,scope:'content_item',effect:'deny_public'},'content_item').effect,'deny_public');
 assert.throws(()=>parseModerationCommand({...moderation,scope:'content_item'},'content_item'),fails('INVALID_INPUT'));
});
test('18.5 report resolution requires old status and bounded accepted action',()=>{
 assert.equal(parseReportResolution({action:'under_review',expectedStatus:'new',reasonCode:'other'}).action,'under_review');
 assert.throws(()=>parseReportResolution({action:'delete',expectedStatus:'new',reasonCode:'other'}),fails('INVALID_INPUT'));
 assert.throws(()=>parseReportResolution({action:'resolved',expectedStatus:'resolved',reasonCode:'other'}),fails('INVALID_INPUT'));
});
test('18.1 report IDs and content IDs are constrained, not Mongo filters',()=>{
 assert.equal(parseReportId('report_'+'a'.repeat(32)),'report_'+'a'.repeat(32));
 assert.throws(()=>parseReportId('report_{$where:1}'),fails('INVALID_INPUT'));
 assert.equal(parseItemId('content_example:1'),'content_example:1');
 assert.throws(()=>parseItemId('..'),fails('INVALID_INPUT'));
});
test('18.8 private ZIP writer creates stored entries with valid offsets and matching hashes',()=>{
 const first=archiveJson({title:'private owner draft',renderer:'v1'}),second=new Uint8Array([0,1,2,3,254,255]);
 const zip=writePortableZip([{path:'content/draft.json',bytes:first},{path:'media/original.png',bytes:second}]);
 const data=Buffer.from(zip);let offset=0;const found=new Map<string,Buffer>();
 while(data.readUInt32LE(offset)===0x04034b50){
  const size=data.readUInt32LE(offset+18),nameLength=data.readUInt16LE(offset+26),extra=data.readUInt16LE(offset+28);
  const name=data.subarray(offset+30,offset+30+nameLength).toString('utf8');
  const start=offset+30+nameLength+extra,bytes=data.subarray(start,start+size);
  found.set(name,bytes);offset=start+size;
 }
 assert.equal(data.readUInt32LE(offset),0x02014b50);assert.equal(found.size,2);
 assert.equal(found.get('content/draft.json')?.toString('utf8').includes('private owner draft'),true);
 assert.equal(archiveSha256(found.get('media/original.png')!),createHash('sha256').update(second).digest('hex'));
});
for(const path of ['../secret','/etc/passwd','content/../../secret','foo\\bar.txt','secret:ads','.',
 'a//b','a/<script>.json','a/../b','a/./b','a/'])test(`18.8 ZIP rejects traversal/injection ${path}`,()=>{
 assert.throws(()=>writePortableZip([{path,bytes:new Uint8Array([1])}]));
});
test('18.8 ZIP refuses duplicate, oversized and >64 entry exports',()=>{
 const entry={path:'safe/file.json',bytes:new Uint8Array([1])};
 assert.throws(()=>writePortableZip([entry,entry]));
 assert.throws(()=>writePortableZip([{path:'safe/file.json',bytes:new Uint8Array(20*1024*1024+1)}]));
 assert.throws(()=>writePortableZip(Array.from({length:65},(_,i)=>({path:`a${i}`,bytes:new Uint8Array([i])}))));
});
